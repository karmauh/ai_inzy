from fastapi import APIRouter, Response, Body
from typing import Annotated, List
from app.schemas import ExportPdfRequest, ResultRow, MAX_DATA_POINTS, rows_to_dicts
from app.services.export_service import ExportService

router = APIRouter()


@router.post("/csv")
def export_csv(data: Annotated[List[ResultRow], Body(max_length=MAX_DATA_POINTS)]):
    """
    Eksportuje wyniki analizy do pliku CSV.
    """
    csv_content = ExportService.generate_csv(rows_to_dicts(data))

    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=stock_analysis.csv"}
    )


@router.post("/pdf")
def export_pdf(request: ExportPdfRequest):
    """
    Eksportuje kompleksowy raport do pliku PDF.
    """
    analysis = {"model_type": request.model_type, "mode": request.mode, "contamination": request.contamination}
    pdf_content = ExportService.generate_pdf(rows_to_dicts(request.data), request.assessment, request.ticker_info, request.language, analysis)

    return Response(
        content=pdf_content,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=market_report_{request.language}.pdf"}
    )
