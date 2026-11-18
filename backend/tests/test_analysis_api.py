import pytest
from fastapi.testclient import TestClient
from main import app
from unittest.mock import patch

client = TestClient(app)

@pytest.fixture
def request_payload():
    return {
        "model_type": "isolation_forest",
        "contamination": 0.1,
        "data": [
            {
                'date': f'2026-04-{i:02d}', 
                'open': 100, 
                'high': 105, 
                'low': 95, 
                'close': 100, 
                'volume': 1000, 
                'returns': 0.01, 
                'volatility': 0.02, 
                'rsi': 50, 
                'atr': 5, 
                'bb_upper': 110, 
                'bb_lower': 90,
                'macd': 0.1,
                'macd_signal': 0.05,
                'ema_20': 100.5,
                'ema_50': 100.1,
                'sma_20': 100.0,
                'sma_50': 99.0
            }
            for i in range(1, 15)
        ],
        "ticker_info": {"symbol": "TEST", "name": "Test Company"}
    }

@patch('app.services.llm_service.LLMService.generate_assessment')
def test_analyze_endpoint_success(mock_generate, request_payload):
    # Mockujemy zewnętrzną usługę LLM, aby test był szybki i polegał na danych lokalnych
    mock_generate.return_value = {
        "sentiment": "Neutral",
        "recommendation": "Hold",
        "summary": "Mockowany test podsumowania algorytmu.",
        "confidence": "Medium"
    }
    
    response = client.post("/api/v1/analyze", json=request_payload)
    
    assert response.status_code == 200
    data = response.json()
    
    # Test struktury odpowiedzi
    assert "results" in data
    assert "assessment" in data
    
    assert len(data["results"]) == 14
    assert data["assessment"]["summary"] == "Mockowany test podsumowania algorytmu."
    assert "is_anomaly" in data["results"][0]
    assert "anomaly_score" in data["results"][0]

def test_analyze_endpoint_invalid_model(request_payload):
    request_payload["model_type"] = "nieistniejacy_model"
    response = client.post("/api/v1/analyze", json=request_payload)

    assert response.status_code == 422


@pytest.mark.parametrize("contamination", [0, -0.1, 0.7])
def test_analyze_endpoint_invalid_contamination(request_payload, contamination):
    request_payload["contamination"] = contamination
    response = client.post("/api/v1/analyze", json=request_payload)

    assert response.status_code == 422


def test_analyze_endpoint_too_little_data(request_payload):
    request_payload["data"] = request_payload["data"][:3]
    response = client.post("/api/v1/analyze", json=request_payload)

    assert response.status_code == 422


@patch('app.services.llm_service.LLMService.generate_assessment')
def test_assessment_endpoint_does_not_rerun_model(mock_generate, request_payload):
    mock_generate.return_value = {"sentiment": "Bullish", "recommendation": "Buy", "summary": "ok", "confidence": "High"}

    with patch('app.services.anomaly_detector.AnomalyDetector.detect_anomalies') as mock_detect:
        response = client.post("/api/v1/assessment", json={
            "results": request_payload["data"],
            "ticker_info": request_payload["ticker_info"],
            "language": "en"
        })
        mock_detect.assert_not_called()

    assert response.status_code == 200
    assert response.json()["recommendation"] == "Buy"
    assert mock_generate.call_args.args[2] == "en"


@patch('app.services.market_data.MarketDataService.get_historical_data')
def test_market_endpoint_provider_error_returns_502(mock_history):
    from app.services.market_data import MarketDataError
    mock_history.side_effect = MarketDataError("timeout")

    response = client.get("/api/v1/market/data/AAPL")

    assert response.status_code == 502


@patch('app.services.market_data.MarketDataService.get_historical_data', return_value=[])
def test_market_endpoint_unknown_symbol_returns_404(_mock_history):
    response = client.get("/api/v1/market/data/NOPE")

    assert response.status_code == 404


def test_market_endpoint_invalid_period():
    response = client.get("/api/v1/market/data/AAPL?period=abc")

    assert response.status_code == 422


@pytest.mark.parametrize("n_runs", [0, 31])
def test_evaluate_endpoint_validates_n_runs(request_payload, n_runs):
    response = client.post("/api/v1/evaluation/evaluate", json={"data": request_payload["data"], "n_runs": n_runs})

    assert response.status_code == 422


def test_analyze_walk_forward_with_too_little_data_returns_400(request_payload):
    request_payload["mode"] = "walk_forward"
    response = client.post("/api/v1/analyze", json=request_payload)

    assert response.status_code == 400
    assert "Walk-forward" in response.json()["detail"]


def test_analyze_rejects_unknown_mode(request_payload):
    request_payload["mode"] = "future"
    response = client.post("/api/v1/analyze", json=request_payload)

    assert response.status_code == 422


def test_evaluate_endpoint_rejects_unknown_scenario(request_payload):
    response = client.post("/api/v1/evaluation/evaluate", json={"data": request_payload["data"], "scenario": "nope"})

    assert response.status_code == 422


@patch('app.services.llm_service.LLMService.generate_assessment')
def test_analysis_settings_are_passed_to_assessment(mock_generate, request_payload):
    mock_generate.return_value = {"sentiment": "Neutral", "recommendation": "Hold", "summary": "ok", "confidence": "Low"}
    request_payload.update(model_type="lof", contamination=0.1)

    client.post("/api/v1/analyze", json=request_payload)
    client.post("/api/v1/assessment", json={"results": request_payload["data"], "model_type": "ocsvm", "mode": "batch", "contamination": 0.02})

    assert mock_generate.call_args_list[0].args[3] == {"model_type": "lof", "mode": "batch", "contamination": 0.1}
    assert mock_generate.call_args_list[1].args[3] == {"model_type": "ocsvm", "mode": "batch", "contamination": 0.02}


@pytest.mark.parametrize("missing", ["open", "high", "low", "close", "volume"])
def test_analyze_rejects_rows_without_ohlcv(request_payload, missing):
    # Wcześniej brak kolumny kończył się KeyError w build_features i odpowiedzią 500
    for row in request_payload["data"]:
        del row[missing]
    response = client.post("/api/v1/analyze", json=request_payload)

    assert response.status_code == 422
    assert missing in str(response.json()["detail"])


def test_evaluate_rejects_rows_without_ohlcv(request_payload):
    data = [{"date": row["date"], "close": row["close"]} for row in request_payload["data"]]
    response = client.post("/api/v1/evaluation/evaluate", json={"data": data})

    assert response.status_code == 422


def test_analyze_rejects_too_many_rows(request_payload):
    from app.schemas import MAX_DATA_POINTS
    request_payload["data"] = request_payload["data"][:1] * (MAX_DATA_POINTS + 1)
    response = client.post("/api/v1/analyze", json=request_payload)

    assert response.status_code == 422


@patch('app.services.llm_service.LLMService.generate_assessment')
def test_analyze_passes_extra_columns_through(mock_generate, request_payload):
    mock_generate.return_value = {"sentiment": "Neutral", "recommendation": "Hold", "summary": "ok", "confidence": "Low"}
    response = client.post("/api/v1/analyze", json=request_payload)

    assert response.status_code == 200
    first = response.json()["results"][0]
    assert first["date"] == "2026-04-01" and first["macd"] == 0.1


EXPLANATION = [{"feature": "volume_ratio", "value": 4.02, "typical": 1.0, "z": 8.7}]


def test_export_csv_endpoint_formats_explanation():
    rows = [{"date": "2026-04-01", "close": 100.0, "is_anomaly": True, "explanation": EXPLANATION},
            {"date": "2026-04-02", "close": 101.0, "is_anomaly": False, "explanation": None}]
    response = client.post("/api/v1/export/csv", json=rows)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "volume_ratio=4.02 (z=+8.7)" in response.text


@pytest.mark.parametrize("explanation", [[{"feature": "volume_ratio", "value": None, "z": 1.0}], "oops"])
def test_export_rejects_malformed_explanation(explanation):
    # Wcześniej błędne wyjaśnienie kończyło się TypeError/KeyError w ExportService i odpowiedzią 500
    rows = [{"date": "2026-04-01", "close": 100.0, "explanation": explanation}]

    assert client.post("/api/v1/export/csv", json=rows).status_code == 422
    assert client.post("/api/v1/export/pdf", json={"data": rows}).status_code == 422


def test_export_pdf_endpoint_returns_pdf():
    rows = [{"date": f"2026-04-{i:02d}", "close": 100.0 + i, "rsi": 50.0, "anomaly_score": 0.1,
             "is_anomaly": i == 3, "signal": "Hold", "explanation": EXPLANATION if i == 3 else None} for i in range(1, 8)]
    response = client.post("/api/v1/export/pdf", json={
        "data": rows, "assessment": {"summary": "Test", "recommendation": "Hold"},
        "ticker_info": {"symbol": "TEST"}, "language": "en", "model_type": "lof", "mode": "batch", "contamination": 0.05,
    })

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.content.startswith(b"%PDF")
