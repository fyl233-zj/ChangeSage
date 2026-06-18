from fastapi import APIRouter, Depends, Request, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models import User
from auth import get_current_user_id
from config import STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRO_PRICE_ID

router = APIRouter()

@router.post("/checkout")
def create_checkout(user_id: int = Depends(get_current_user_id), db: Session = Depends(get_db)):
    if not STRIPE_SECRET_KEY or not STRIPE_PRO_PRICE_ID:
        raise HTTPException(status_code=500, detail="Stripe not configured. Set STRIPE_SECRET_KEY and STRIPE_PRO_PRICE_ID in .env")
    import stripe
    stripe.api_key = STRIPE_SECRET_KEY
    user = db.query(User).filter(User.id == user_id).first()
    try:
        session = stripe.checkout.Session.create(
            payment_method_types=["card"],
            line_items=[{"price": STRIPE_PRO_PRICE_ID, "quantity": 1}],
            mode="subscription",
            success_url="https://changesage.io/success?session_id={CHECKOUT_SESSION_ID}",
            cancel_url="https://changesage.io/cancel",
            customer_email=user.email,
            metadata={"user_id": str(user_id)},
        )
        return {"url": session.url}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Stripe error: {str(e)}")

@router.post("/webhook")
async def webhook(request: Request, db: Session = Depends(get_db)):
    if not STRIPE_SECRET_KEY or not STRIPE_WEBHOOK_SECRET:
        return {"ok": True}
    import stripe
    stripe.api_key = STRIPE_SECRET_KEY
    payload = await request.body()
    sig = request.headers.get("stripe-signature")
    try:
        event = stripe.Webhook.construct_event(payload, sig, STRIPE_WEBHOOK_SECRET)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid webhook signature")
    if event["type"] == "checkout.session.completed":
        sess = event["data"]["object"]
        uid = int(sess.get("metadata", {}).get("user_id", 0))
        if uid:
            user = db.query(User).filter(User.id == uid).first()
            if user:
                user.plan = "pro"
                user.stripe_customer_id = sess.get("customer")
                db.commit()
    elif event["type"] == "customer.subscription.deleted":
        sub = event["data"]["object"]
        user = db.query(User).filter(User.stripe_customer_id == sub.get("customer")).first()
        if user:
            user.plan = "free"
            db.commit()
    return {"ok": True}
