from .data_service import InvalidRequest


def compare(data, predictions, fund_ids, observed):
    histories = {fund_id: data.group(fund_id) for fund_id in fund_ids}
    eligible_dates = [
        set(data.eligible_groups.get(fund_id, data.eligible.iloc[:0]).date)
        for fund_id in fund_ids
    ]
    shared = set.intersection(*eligible_dates)
    if observed is None:
        if not shared:
            raise InvalidRequest(
                "Selected funds have no common eligible observation date"
            )
        observed = max(shared)
    results = [predictions.predict(fund_id, observed) for fund_id in fund_ids]
    series = {}
    for fund_id, history in histories.items():
        values = history[history.nav_per_unit.gt(0) & (history.date <= observed)]
        series[fund_id] = values.set_index("date").nav_per_unit
    common = sorted(
        set.intersection(*(set(values.index) for values in series.values()))
    )
    warnings = (
        []
        if len(common) > 1
        else ["Fewer than two shared historical NAV observations."]
    )
    funds = []
    for prediction in results:
        fund_id = prediction["fund_id"]
        values = series[fund_id]
        row = data.observation(fund_id, observed)
        funds.append(
            {
                "fund": data.fund_records(row)[0],
                "prediction": prediction,
                "normalized_nav": [
                    {
                        "date": day,
                        "nav_index": float(values[day] / values[common[0]] * 100),
                    }
                    for day in common
                ],
            }
        )
    return {
        "observation_date": observed,
        "common_history_dates": common,
        "funds": funds,
        "warnings": warnings,
    }
