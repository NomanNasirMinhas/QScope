"""ASGI entry point. Run with python -m uvicorn qscope.main:app."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .api.models import Problem
from .api.routes import invalid_input, router

app = FastAPI(
    title="QScope",
    version="0.1.0",
    description=(
        "Step through small ideal OpenQASM 2 circuits. Run the example in POST /api/trace "
        "to find a phase flip. Use POST /api/experiment for noisy Z-basis measurements. "
        "The server keeps no session or circuit history."
    ),
    swagger_ui_parameters={"tryItOutEnabled": True},
)
app.include_router(router)


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Return the first actionable field error without echoing the request body."""
    error = exc.errors()[0]
    location = error["loc"]
    field = location[1] if len(location) > 1 and isinstance(location[1], str) else "body"
    if error["type"] == "json_invalid":
        return invalid_input(
            Problem(code="invalid_json", field="body", message="Send a valid JSON object.")
        )
    return invalid_input(Problem(code="invalid_request", field=field, message=error["msg"]))
