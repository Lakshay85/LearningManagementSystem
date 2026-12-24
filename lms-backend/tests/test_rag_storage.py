"""The real AI search SQL and file reading, without the embedding model."""
import io
import zipfile

import pytest
import pytest_asyncio
from sqlalchemy import text

from app.quiz.ai_generator import quiz_ai_generator
from app.rag.db_service import rag_db_service
from app.rag.ingestion.office_text import extract_text
from app.rag.structure.smart_retriever import SmartRetriever

VECTOR = [1.0] + [0.0] * 1023


@pytest_asyncio.fixture
async def chunks(pg_session):
    async with pg_session() as s:
        await s.execute(text("TRUNCATE rag_documents"))
        await s.commit()
    for doc, course in (("d1", "c1"), ("d2", "c1"), ("d3", "c2")):
        await rag_db_service.insert_document(doc, f"{doc}.pdf", "pdf", 0, f"gravity from {doc}", VECTOR,
                                             {"courseId": course, "lmsDocumentId": f"lms-{doc}"})


async def search(filters):
    return sorted(r["doc_id"] for r in await rag_db_service.similarity_search(VECTOR, 10, filters))


async def test_search_stays_inside_the_given_courses(chunks):
    assert await search({"courseIds": ["c1"]}) == ["d1", "d2"]
    assert await search({"courseIds": ["c1", "c2"]}) == ["d1", "d2", "d3"]
    assert await search({"courseIds": []}) == []
    assert await search({"courseIds": ["c1"], "lmsDocumentId": "lms-d3"}) == []
    assert await search({}) == await search(None) == ["d1", "d2", "d3"]

    keyword = SmartRetriever.__new__(SmartRetriever)
    found = await keyword.keyword_search(["gravity"], 10, {"courseIds": ["c2"]})
    assert [r["doc_id"] for r in found] == ["d3"]
    assert await keyword.keyword_search(["gravity"], 10, {"courseIds": []}) == []


async def test_removed_material_is_no_longer_found(chunks):
    assert await rag_db_service.get_document_course("d3") == "c2"
    assert await rag_db_service.get_document_course("missing") is None
    await rag_db_service.delete_by_metadata("lmsDocumentId", "lms-d1")
    assert await search({}) == ["d2", "d3"]
    await rag_db_service.delete_by_metadata("courseId", "c1")
    assert await search({}) == ["d3"]


async def test_quiz_generator_uses_the_chosen_documents(chunks):
    assert await quiz_ai_generator._fetch_document_chunks(["lms-d2"], "c1") == ["gravity from d2"]
    assert await quiz_ai_generator._fetch_document_chunks(["lms-d3"], "c1") == []  # another course's file


def archive(**files):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as z:
        for name, body in files.items():
            z.writestr(name, body)
    return data.getvalue()


def test_office_files_become_readable_text():
    w = 'xmlns:w="http://w"'
    docx = archive(**{"word/document.xml": f'<w:d {w}><w:p><w:r><w:t>Hello </w:t></w:r><w:r><w:t>world</w:t></w:r></w:p><w:p><w:t>Two</w:t></w:p></w:d>'})
    assert extract_text("a.DOCX", docx) == "Hello world\nTwo"
    slide = '<p:s xmlns:p="http://p" xmlns:a="http://a"><a:p><a:r><a:t>{}</a:t></a:r></a:p></p:s>'
    pptx = archive(**{f"ppt/slides/slide{i}.xml": slide.format(f"T{i}") for i in (10, 2, 1)})
    assert extract_text("a.pptx", pptx) == "Slide 1\nT1\n\nSlide 2\nT2\n\nSlide 3\nT10"
    x = 'xmlns="http://x"'
    xlsx = archive(**{"xl/sharedStrings.xml": f"<sst {x}><si><t>Name</t></si><si><t>Marks</t></si></sst>",
                      "xl/worksheets/sheet1.xml": f'<w {x}><row><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row>'
                                                  f'<row><c t="inlineStr"><is><t>Asha</t></is></c><c><v>91</v></c></row></w>'})
    assert extract_text("a.xlsx", xlsx) == "Name | Marks\nAsha | 91"
    assert extract_text("a.txt", "héllo".encode()) == "héllo"
    with pytest.raises(ValueError, match="docx"):
        extract_text("old.doc", b"\xd0\xcf\x11\xe0")
