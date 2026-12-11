"""Имитация контроля въезда на парковку на 12 мест."""

import argparse
import csv
from pathlib import Path

CAPACITY = 12
INITIAL_EXITS = (3, 4, 6, 7, 9, 10)
NORMAL = (1, 1, 0, 2, 1, 0, 1, 1, 0, 2, 1, 0)
PEAK = (1, 2, 3, 3, 2, 3, 1, 2, 2, 1, 2, 0)
SCENARIOS = {"normal": NORMAL, "peak": PEAK, "fault": PEAK}


def read_free_places(parked, unavailable):
    """Вернуть места, свободное состояние которых подтверждено датчиками."""
    return set(range(1, CAPACITY + 1)) - parked.keys() - unavailable


def simulate(scenario):
    """Обрабатывать выезды, затем заявки на въезд последовательно."""
    # Объект управления: номер занятого места и минута его освобождения.
    parked = dict(enumerate(INITIAL_EXITS, 1))
    history = []
    for minute, arrivals in enumerate(SCENARIOS[scenario]):
        departures = sum(end == minute for end in parked.values())
        parked = {place: end for place, end in parked.items() if end > minute}
        unavailable = {12} if scenario == "fault" and 2 <= minute < 8 else set()
        assignments = []
        for request in range(arrivals):
            free_places = read_free_places(parked, unavailable)
            if not free_places:
                break
            # Контроллер назначает место, шлагбаум разрешает один въезд.
            place = min(free_places)
            stay = 4 + (minute + request) % 4
            parked[place] = minute + stay
            assignments.append(place)
        # Табло получает новое состояние после подтверждения каждого въезда.
        history.append({
            "scenario": scenario,
            "minute": minute,
            "arrivals": arrivals,
            "admitted": len(assignments),
            "refused": arrivals - len(assignments),
            "departures": departures,
            "occupied": len(parked),
            "confirmed_free": len(read_free_places(parked, unavailable)),
            "unavailable_sensors": len(unavailable),
            "assigned_places": " ".join(map(str, assignments)),
        })
    return history


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scenario", choices=("all", *SCENARIOS), default="all")
    parser.add_argument("--csv", type=Path, help="путь к журналу моделирования")
    args = parser.parse_args()
    scenarios = SCENARIOS if args.scenario == "all" else (args.scenario,)
    log = []
    for scenario in scenarios:
        rows = simulate(scenario)
        log.extend(rows)
        arrivals = sum(row["arrivals"] for row in rows)
        admitted = sum(row["admitted"] for row in rows)
        peak = max(len(INITIAL_EXITS), max(row["occupied"] for row in rows))
        print(f"{scenario}: заявок {arrivals}, допущено {admitted}, "
              f"отказов {arrivals - admitted}, "
              f"пиковая занятость {peak}/{CAPACITY}")
    if args.csv:
        with args.csv.open("w", encoding="utf-8-sig", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=log[0], delimiter=";")
            writer.writeheader()
            writer.writerows(log)


if __name__ == "__main__":
    main()
