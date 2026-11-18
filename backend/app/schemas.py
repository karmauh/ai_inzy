from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field

ModelType = Literal['isolation_forest', 'lof', 'ocsvm', 'autoencoder', 'ensemble']
Language = Literal['pl', 'en']
DetectionMode = Literal['batch', 'walk_forward']
Scenario = Literal['basic', 'extended']

# Minimalna liczba sesji potrzebna, by modele (np. LOF) miały sensowne sąsiedztwo
MIN_DATA_POINTS = 10
# Górny limit sesji w jednym zapytaniu (~20 lat notowań dziennych). Chroni serwer przed bardzo kosztownymi
# obliczeniami (walk-forward, benchmark z wieloma przebiegami); frontend oferuje okresy do 5 lat (~1260 sesji).
MAX_DATA_POINTS = 5000


class ExplanationItem(BaseModel):
    """Cecha najbardziej odbiegająca od normy w danej sesji (AnomalyDetector.explain)."""
    feature: str
    value: float
    typical: float
    z: float


class _Row(BaseModel):
    # Pozostałe kolumny (wskaźniki techniczne, wyniki modelu) są przekazywane dalej bez zmian
    model_config = ConfigDict(extra='allow')

    date: Optional[str] = None
    explanation: Optional[List[ExplanationItem]] = None


class Candle(_Row):
    """Sesja wejściowa do analizy: kolumny OHLCV są wymagane (wartość może być pusta – brak notowania)."""
    open: Optional[float]
    high: Optional[float]
    low: Optional[float]
    close: Optional[float]
    volume: Optional[float]


class ResultRow(_Row):
    """Sesja z wynikami analizy (ocena AI, eksport) – kolumny cenowe opcjonalne."""
    open: Optional[float] = None
    high: Optional[float] = None
    low: Optional[float] = None
    close: Optional[float] = None
    volume: Optional[float] = None


def rows_to_dicts(rows: List[_Row]) -> List[Dict[str, Any]]:
    """Serwisy operują na słownikach (jak zwraca je MarketDataService); pomijamy pola nieprzesłane przez klienta."""
    return [row.model_dump(exclude_unset=True) for row in rows]


class AnalyzeRequest(BaseModel):
    data: List[Candle] = Field(min_length=MIN_DATA_POINTS, max_length=MAX_DATA_POINTS)
    model_type: ModelType = 'lof'
    contamination: float = Field(default=0.05, gt=0, le=0.5)
    mode: DetectionMode = 'batch'
    ticker_info: Optional[Dict[str, Any]] = None
    language: Language = 'pl'


class AssessmentRequest(BaseModel):
    results: List[ResultRow] = Field(min_length=1, max_length=MAX_DATA_POINTS)
    ticker_info: Optional[Dict[str, Any]] = None
    language: Language = 'pl'
    # Ustawienia, na których powstały wyniki – opisywane w kontekście dla modelu językowego
    model_type: Optional[ModelType] = None
    mode: Optional[DetectionMode] = None
    contamination: Optional[float] = Field(default=None, gt=0, le=0.5)


class EvaluateRequest(BaseModel):
    data: List[Candle] = Field(min_length=MIN_DATA_POINTS, max_length=MAX_DATA_POINTS)
    fraction: float = Field(default=0.05, gt=0, le=0.5)
    # Liczba powtórzeń ewaluacji z różnymi seedami (wynik: średnia ± odchylenie standardowe)
    n_runs: int = Field(default=10, ge=1, le=30)
    mode: DetectionMode = 'batch'
    # Zestaw wstrzykiwanych anomalii: 'basic' (duże, pojedyncze) lub 'extended' (realistyczne, także wielosesyjne)
    scenario: Scenario = 'basic'
    models: List[ModelType] = Field(
        default_factory=lambda: ['isolation_forest', 'lof', 'ocsvm', 'autoencoder', 'ensemble'],
        min_length=1,
    )


class ExportPdfRequest(BaseModel):
    data: List[ResultRow] = Field(default_factory=list, max_length=MAX_DATA_POINTS)
    assessment: Dict[str, Any] = Field(default_factory=dict)
    ticker_info: Dict[str, Any] = Field(default_factory=dict)
    language: Language = 'pl'
    model_type: Optional[ModelType] = None
    mode: Optional[DetectionMode] = None
    contamination: Optional[float] = Field(default=None, gt=0, le=0.5)
