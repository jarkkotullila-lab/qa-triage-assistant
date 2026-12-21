from __future__ import annotations

from abc import ABC, abstractmethod
from pydantic import BaseModel

from models import TicketDraft


class ExportResult(BaseModel):
    provider: str
    success: bool
    external_id: str | None = None
    external_url: str | None = None
    message: str = ""


class BaseExporter(ABC):
    """v2 extension point for pushing finalized TicketDrafts to Jira, GitHub, Linear, or ADO."""

    provider_name: str

    @abstractmethod
    async def export_ticket(self, ticket: TicketDraft, target_project: str | None = None) -> ExportResult:
        """Push an approved bug ticket draft to an external tracker."""
        raise NotImplementedError