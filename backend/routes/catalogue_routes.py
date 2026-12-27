"""Public catalogue and server-validated quotes. The pricing page, signup and billing all read these."""
from fastapi import APIRouter, HTTPException, Response

import catalogue as cat


def register_catalogue_routes(api_router: APIRouter):
    @api_router.get("/catalogue")
    async def get_catalogue(response: Response):
        response.headers["Cache-Control"] = "public, max-age=300"
        return cat.public_catalogue()

    @api_router.post("/quotes")
    async def make_quote(body: dict):
        try:
            q = cat.quote(body.get("segment"), body.get("tier"), body.get("qty") or 1, body.get("sites") or 1, body.get("interval") or "monthly")
        except cat.QuoteError as e:
            raise HTTPException(422, {"error": e.code, "message": str(e)})
        if q["eligible"]:
            q["quote_id"] = cat.sign_quote(q)
        return q

    @api_router.get("/quotes/{quote_id}")
    async def read_quote(quote_id: str):
        try:
            q = cat.read_quote(quote_id)
        except cat.QuoteError as e:
            raise HTTPException(422, {"error": e.code, "message": str(e)})
        return {**q, "quote_id": quote_id}
