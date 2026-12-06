from .data_service import InvalidRequest


def compare(data, fund_ids, observed):
    histories = {fund_id: data.group(fund_id) for fund_id in fund_ids}
    shared = set.intersection(
        *(
            set(history.loc[history.nav_per_unit.gt(0), "date"])
            for history in histories.values()
        )
    )
    if not shared:
        raise InvalidRequest("Selected funds have no common observed NAV date.")
    observed = observed or max(shared)
    if observed not in shared:
        raise InvalidRequest("Selected funds require a common observed NAV date.")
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
    for fund_id in fund_ids:
        values = series[fund_id]
        row = histories[fund_id].loc[lambda frame: frame.date.eq(observed)]
        funds.append(
            {
                "fund": data.fund_records(row)[0],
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
