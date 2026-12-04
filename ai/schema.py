"""Structured schemas exchanged with the LLM and returned to the API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LLMSection(StrictModel):
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=120)
    text: str = Field(min_length=1, max_length=3_000)


class LLMRecommendation(StrictModel):
    finding_code: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=120)
    text: str = Field(min_length=1, max_length=1_500)


class LLMOutput(StrictModel):
    sections: list[LLMSection] = Field(min_length=1, max_length=4)
    recommendations: list[LLMRecommendation] = Field(default_factory=list, max_length=5)


class AISection(StrictModel):
    id: str
    title: str
    text: str


class AIRecommendation(StrictModel):
    finding_code: str
    title: str
    text: str


class AICommentary(StrictModel):
    title: str
    sections: list[AISection]
    recommendations: list[AIRecommendation]
    source: Literal["llm", "fallback"]
    verified: bool
    model: str | None = None
    fallback_reason: str | None = None
