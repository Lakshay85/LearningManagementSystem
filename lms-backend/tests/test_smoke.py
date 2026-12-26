"""Opens every GET address as every role. It does not check the answers, only that nothing crashes."""
import re

import pytest

from app.main import app

STREAMS = ("/notifications/sse", "/ingest/progress/{taskId}")  # these stay open
CONTENT = {"courses/content": "text_lesson", "documentId": "doc", "document_id": "doc", "quizId": "quiz",
           "courseId": "course", "user_id": "student", "code": "quiz", "taskId": "quiz", "docId": "doc",
           "sessionId": "quiz", "assignmentId": "quiz", "studentId": "student", "teacherId": "teacher", "classId": "quiz", "token": "quiz", "fileId": "quiz", "/videos/": "video", "/documents/": "doc", "/courses/": "course"}


def addresses():
    return sorted(path for path, methods in app.openapi()["paths"].items() if "get" in methods and path not in STREAMS)


def fill(path, ids):
    def value(match):
        name = match.group(1)
        for key, target in CONTENT.items():
            if key == name or (not key.isidentifier() and key.strip("/") in path):
                return ids[target]
        raise AssertionError(f"No example value for {name} in {path}")
    return re.sub(r"\{(\w+)\}", value, path)


@pytest.mark.parametrize("name", [None, "student", "teacher", "parent", "admin"])
async def test_no_read_address_crashes(world, name):
    paths = addresses()
    assert len(paths) > 50
    crashed = []
    for path in paths:
        try:
            r = await world.call(name, "GET", fill(path, world.ids))
            if r.status_code >= 500:
                crashed.append((path, r.status_code))
        except AssertionError:
            raise
        except Exception as error:  # the test client passes server errors straight through
            crashed.append((path, repr(error)[:120]))
    assert crashed == []
