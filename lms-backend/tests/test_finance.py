"""Coupons at the checkout, the split of every sale, and payouts. Razorpay is faked."""
import asyncio
import csv
import io
import uuid
from datetime import timedelta
from decimal import Decimal
from types import SimpleNamespace

import pytest
from sqlalchemy import select, text, update

from app.clock import to_iso, utcnow
from app.config import settings
from app.models.models import AuditLog, Course, CourseEnrollment, Notification, User
from app.payments import razorpay_client
from app.payments.coupons import discount
from app.payments.models import Coupon, PaymentOrder
from tests.test_integration import KEY_SECRET, checkout_sig


@pytest.fixture
async def shop(world, monkeypatch):
    """The teacher's course costs 1,000 rupees."""
    payments = {}

    async def create(key_id, key_secret, amount, currency, receipt, notes):
        return {"id": f"order_{uuid.uuid4().hex[:10]}", "amount": amount, "currency": currency}

    async def fetch(key_id, key_secret, payment_id):
        return payments[payment_id]
    monkeypatch.setattr(razorpay_client, "create_order", create)
    monkeypatch.setattr(razorpay_client, "fetch_payment", fetch)
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "rzp_test_abc")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", KEY_SECRET)
    await world.update(Course, "course", isFree=False, price=Decimal("1000"))
    async with world.Session() as s:
        await s.execute(text("DELETE FROM course_enrollments"))
        await s.commit()

    class Shop:
        url = f"/payments/courses/{world.ids['course']}"

        async def coupon(self, who="teacher", **values):
            body = {"code": "SAVE", "courseId": world.ids["course"], **values}
            return await world.call(who, "POST", "/coupons", json=body)

        async def quote(self, code="SAVE", who="student"):
            return await world.call(who, "POST", f"{self.url}/quote", json={"couponCode": code})

        async def order(self, who="student", code=None):
            return await world.call(who, "POST", f"{self.url}/order", json={"couponCode": code} if code else None)

        async def buy(self, who="student", code=None, days_ago=0):
            r = await self.order(who, code)
            assert r.status_code == 201, r.text
            order = r.json()
            if order.get("status") != "paid":
                pid = f"pay_{uuid.uuid4().hex[:8]}"
                payments[pid] = {"id": pid, "order_id": order["orderId"], "amount": order["amount"], "currency": "INR", "status": "captured"}
                r = await world.call(who, "POST", "/payments/verify", json={
                    "razorpay_order_id": order["orderId"], "razorpay_payment_id": pid,
                    "razorpay_signature": checkout_sig(order["orderId"], pid)})
                assert r.status_code == 200, r.text
            if days_ago:
                await self.orders(paidAt=utcnow() - timedelta(days=days_ago))
            return order

        async def orders(self, **values):
            async with world.Session() as s:
                if values:
                    await s.execute(update(PaymentOrder).values(**values))
                    await s.commit()
                return (await s.execute(select(PaymentOrder).order_by(PaymentOrder.createdAt))).scalars().all()

        async def mine(self):
            return (await world.call("teacher", "GET", "/faculty/earnings")).json()

        async def pay_out(self, paise, who="admin", **more):
            return await world.call(who, "POST", "/admin/payouts", json={
                "teacherId": world.ids["teacher"], "amountPaise": paise, **more})
    return Shop()


@pytest.mark.parametrize("coupon, price, off", [
    ({"percentOff": 10}, 49950, 4995), ({"percentOff": 15}, 9990, 1499), ({"percentOff": 100}, 49900, 49900),
    ({"percentOff": 99}, 5000, 5000),  # 50 paise cannot be charged, so it is free
    ({"amountOffPaise": 10000}, 49900, 10000), ({"amountOffPaise": 60000}, 49900, 49900)])
def test_what_a_coupon_takes_off(coupon, price, off):
    values = {"percentOff": None, "amountOffPaise": None, **coupon}
    assert discount(SimpleNamespace(**values), price) == off


async def test_buying_with_a_coupon(world, shop):
    assert (await shop.coupon(code=" save 20 ", percentOff=20)).json()["code"] == "SAVE20"
    assert (await shop.quote("Save20")).json() == {
        "couponCode": "SAVE20", "pricePaise": 100000, "discountPaise": 20000, "amountPaise": 80000}
    order = await shop.buy(code="save20")
    assert order["amount"] == 80000
    (row,) = await shop.orders()
    assert (row.amountPaise, row.discountPaise, row.couponCode, row.commissionPercent, row.courseTitle, str(row.teacherId)) == (
        80000, 20000, "SAVE20", 20, "Physics", world.ids["teacher"])
    (coupon,) = (await world.call("teacher", "GET", "/coupons")).json()
    assert (coupon["uses"], coupon["revenuePaise"]) == (1, 80000)
    assert (await world.call("student", "GET", f"/courses/{world.ids['course']}/progress")).status_code == 200


async def test_a_full_discount_enrolls_without_a_payment(world, shop, monkeypatch):
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "")  # works even when payments are not set up
    await shop.coupon(percentOff=100, maxUses=1)
    assert (await shop.order(code="SAVE")).json() == {"status": "paid", "amount": 0, "courseId": world.ids["course"]}
    assert (await world.call("student", "GET", f"/courses/{world.ids['course']}/progress")).status_code == 200
    assert (await shop.order(code="SAVE")).status_code == 409  # enrolled already
    assert (await shop.quote(who="outsider")).json()["detail"] == "This code has been used up"
    assert (await shop.order("outsider")).status_code == 503


async def test_when_a_code_does_not_work(world, shop):
    unknown = (await shop.quote("NOPE")).json()["detail"]
    await shop.coupon(percentOff=10)
    await world.update(Course, "other", isFree=False, price=Decimal("50"))
    r = await world.call("student", "POST", f"/payments/courses/{world.ids['other']}/quote", json={"couponCode": "SAVE"})
    assert (r.status_code, r.json()["detail"]) == (404, unknown)  # does not tell that the code exists
    coupon = (await world.call("teacher", "GET", "/coupons")).json()[0]["id"]

    async def change(**values):
        assert (await world.call("teacher", "PATCH", f"/coupons/{coupon}", json=values)).status_code == 204
    await change(expiresAt=to_iso(utcnow() - timedelta(minutes=1)))
    assert "expired" in (await shop.quote()).json()["detail"]
    await change(expiresAt=None, isActive=False)
    assert (await shop.quote()).status_code == 404 and (await shop.order(code="SAVE")).status_code == 404
    await change(isActive=True)
    await shop.buy(code="SAVE")
    async with world.Session() as s:
        await s.execute(text("DELETE FROM course_enrollments"))
        await s.commit()
    assert "already used" in (await shop.quote()).json()["detail"]
    assert await shop.orders() and (await shop.quote(who="parent")).status_code == 403
    for _ in range(40):
        last = await shop.quote("GUESS")
    assert last.status_code == 429


async def test_the_last_use_goes_to_one_student(world, shop):
    await shop.coupon(percentOff=50, maxUses=1)
    results = await asyncio.gather(shop.order("student", "SAVE"), shop.order("outsider", "SAVE"))
    assert sorted(r.status_code for r in results) == [201, 409]
    await shop.orders(createdAt=utcnow() - timedelta(hours=1))  # the first one never paid
    loser = "outsider" if results[0].status_code == 201 else "student"
    assert (await shop.order(loser, "SAVE")).status_code == 201


async def test_the_same_order_is_used_again_only_for_the_same_coupon(shop):
    await shop.coupon(percentOff=10)
    first, again = (await shop.order(code="SAVE")).json(), (await shop.order(code="SAVE")).json()
    full = (await shop.order()).json()
    assert first["orderId"] == again["orderId"] != full["orderId"] and full["amount"] == 100000


async def test_who_may_make_coupons(world, shop):
    assert (await shop.coupon(percentOff=10, courseId=None)).status_code == 400
    assert (await shop.coupon("admin", code="ALL", percentOff=5, courseId=None)).status_code == 201
    assert (await shop.quote("ALL")).json()["discountPaise"] == 5000
    for who, code in (("rival", 403), ("student", 403), ("parent", 403)):
        assert (await shop.coupon(who, percentOff=10)).status_code == code
    assert (await shop.coupon(percentOff=10)).status_code == 201 and (await shop.coupon(percentOff=20)).status_code == 409
    for bad in ({}, {"percentOff": 10, "amountOffPaise": 100}, {"percentOff": 0}, {"percentOff": 101}, {"percentOff": 5, "code": "A!"},
                {"amountOffPaise": 5}, {"percentOff": 5, "maxUses": 0}):
        assert (await shop.coupon(**{"code": "NEW", **bad})).status_code == 422, bad
    assert (await shop.coupon(code="OLD", percentOff=5, expiresAt=to_iso(utcnow()))).status_code == 400
    assert len((await shop.coupon(code=None, percentOff=5)).json()["code"]) == 8
    listed = {c["code"]: c["id"] for c in (await world.call("admin", "GET", "/coupons")).json()}
    assert "ALL" in listed and "ALL" not in [c["code"] for c in (await world.call("teacher", "GET", "/coupons")).json()]
    assert (await world.call("rival", "GET", "/coupons")).json() == []
    assert (await world.call("teacher", "DELETE", f"/coupons/{listed['ALL']}")).status_code == 404
    assert (await world.call("rival", "PATCH", f"/coupons/{listed['SAVE']}", json={"isActive": False})).status_code == 403
    async with world.Session() as s:
        await s.execute(text("UPDATE admins SET \"adminLevel\" = 'standard', permissions = '[]'"))
        await s.commit()
    assert (await world.call("admin", "GET", "/coupons")).status_code == 403
    assert (await world.call("admin", "GET", "/admin/earnings")).status_code == 403


async def test_how_a_sale_is_shared(world, shop):
    await world.setting("platformCommissionPercent", 12.5)
    await world.update(Course, "course", price=Decimal("999.99"))
    await shop.buy(days_ago=8)
    await world.setting("platformCommissionPercent", 50)  # only for new sales
    await shop.coupon(percentOff=10)
    await shop.buy("outsider", "SAVE")
    totals = (await shop.mine())["totals"]
    # 99999: 12500 commission. 89999: 45000 commission, and too new to be paid out
    assert totals == {"sales": 2, "gross": 189998, "refunded": 0, "commission": 57500, "share": 132498,
                      "pending": 44999, "paidOut": 0, "available": 87499}
    shown = await shop.mine()
    assert shown["months"][-1]["sales"] >= 1 and len(shown["months"]) == 12 and shown["courses"][0]["sharePaise"] == 132498
    rows = (await world.call("teacher", "GET", "/faculty/earnings/sales")).json()["sales"]
    assert [(r["studentName"], r["couponCode"], r["commissionPaise"], r["sharePaise"]) for r in rows] == [
        ("outsider L", "SAVE", 45000, 44999), ("student L", None, 12500, 87499)]
    assert (await world.call("rival", "GET", "/faculty/earnings")).json()["totals"]["share"] == 0


async def test_payouts_and_a_refund_after_one(world, shop):
    await shop.buy(days_ago=8)
    assert (await shop.pay_out(80001)).json()["detail"] == "Only ₹800.00 can be paid out right now"
    r = await shop.pay_out(50000, reference=" UTR123 ")
    assert r.status_code == 201, r.text
    both = await asyncio.gather(shop.pay_out(30000), shop.pay_out(30000))  # two administrators at once
    assert sorted(x.status_code for x in both) == [201, 409]
    shown = await shop.mine()
    assert shown["totals"]["available"] == 0 and shown["totals"]["paidOut"] == 80000
    assert [p["reference"] for p in shown["payouts"]] == [None, "UTR123"]
    await asyncio.sleep(0.2)
    async with world.Session() as s:
        notes = (await s.execute(select(Notification.message).where(Notification.userId == uuid.UUID(world.ids["teacher"])))).scalars().all()
        assert any("₹500.00" in m and "UTR123" in m for m in notes)
    await shop.orders(refundedPaise=100000, status="refunded")  # the money is owed back, and settles with later sales
    totals = (await shop.mine())["totals"]
    assert (totals["sales"], totals["share"], totals["available"]) == (0, 0, -80000)
    assert (await shop.pay_out(1)).json()["detail"] == "Only ₹0.00 can be paid out right now"

    mistake = shown["payouts"][0]["id"]
    assert (await world.call("teacher", "DELETE", f"/admin/payouts/{mistake}")).status_code == 403
    assert (await world.call("admin", "DELETE", f"/admin/payouts/{mistake}")).status_code == 204
    assert (await shop.mine())["totals"]["paidOut"] == 50000
    async with world.Session() as s:
        actions = (await s.execute(select(AuditLog.action))).scalars().all()
    assert actions.count("payout.recorded") == 2 and actions.count("payout.removed") == 1
    for who in ("teacher", "student"):
        assert (await shop.pay_out(1, who)).status_code == 403
        assert (await world.call(who, "GET", "/admin/earnings")).status_code == 403


async def test_the_overview_for_administrators(world, shop):
    await shop.buy(days_ago=8)
    await shop.pay_out(10000)
    shown = (await world.call("admin", "GET", "/admin/earnings")).json()
    assert shown["totals"] == {"sales": 1, "salesPaise": 100000, "commissionPaise": 20000, "sharePaise": 80000, "availablePaise": 70000}
    assert [(t["email"], t["availablePaise"], t["paidOutPaise"]) for t in shown["teachers"]] == [("teacher@x.com", 70000, 10000)]
    one = (await world.call("admin", "GET", f"/admin/earnings/{world.ids['teacher']}")).json()
    assert one["totals"]["available"] == 70000


async def test_records_stay_when_courses_and_accounts_go(world, shop):
    await shop.coupon(percentOff=10)
    await shop.buy(code="SAVE", days_ago=8)
    await world.call("admin", "DELETE", f"/admin/users/{world.ids['student']}")
    assert (await world.call("teacher", "DELETE", f"/courses/{world.ids['course']}")).status_code == 200
    (row,) = await shop.orders()
    assert row.userId is None and row.courseId is None and row.couponId is None and row.couponCode == "SAVE"
    shown = await shop.mine()
    assert shown["totals"]["available"] == 72000 and shown["courses"][0]["title"] == "Physics"
    assert (await world.call("teacher", "GET", "/faculty/earnings/sales")).json()["sales"][0]["studentName"] == "Deleted account"


async def test_the_spreadsheet(world, shop):
    async with world.Session() as s:
        await s.execute(update(User).where(User.email == "student@x.com").values(firstName="=HYPERLINK(1)", lastName="Ö"))
        await s.commit()
    await shop.buy()
    r = await world.call("teacher", "GET", "/faculty/earnings/export")
    assert r.headers["content-type"].startswith("text/csv")
    header, row = list(csv.reader(io.StringIO(r.content.decode("utf-8-sig"))))
    assert dict(zip(header, row)) | {"Date": ""} == {
        "Date": "", "Course": "Physics", "Student": "'=HYPERLINK(1) Ö", "Coupon": "", "Discount": "0.00", "Paid": "1000.00",
        "Refunded": "0.00", "Commission %": "20", "Commission": "200.00", "Teacher's share": "800.00"}
    assert (await world.call("admin", "GET", f"/admin/earnings/{world.ids['teacher']}/export")).content == r.content


async def test_the_platforms_share_has_to_make_sense(world):
    for value, code in ((15, 200), (0, 200), (12.5, 200), (101, 400), (-1, 400), ("20", 400), (True, 400), (None, 400)):
        assert (await world.call("admin", "PATCH", "/admin/settings/platformCommissionPercent", json={"value": value})).status_code == code, value
    assert (await world.call("admin", "PATCH", "/admin/settings/payoutHoldDays", json={"value": 2.5})).status_code == 400
