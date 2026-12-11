"""Имитация управления освещением четырёх зон университета."""

import argparse
import csv
from pathlib import Path

# Мощность и свет при 100%, дневной свет по трём периодам,
# интервалы занятости с включённым началом и исключённым концом.
ZONES = {
    "A101": (42, 430, (270, 360, 160), ((5, 27), (35, 52))),
    "A102": (40, 400, (170, 250, 110), ((0, 18), (31, 50))),
    "B201": (38, 370, (60, 90, 25), ((12, 44),)),
    "B202": (36, 350, (10, 30, 5), ((8, 22), (27, 40))),
}
SCENARIOS = ("always", "auto", "fault")
TARGET_LUX = 300
LEVELS = (0, 30, 70, 100)


def control_light(reading, absence, full_lux, previous_level):
    """Выбрать минимальную достаточную ступень или режим при сбое."""
    if reading is None:
        return 100
    if absence >= 5:
        return 0
    daylight = max(0, reading - full_lux * previous_level / 100)
    return next(
        (level for level in LEVELS if daylight + full_lux * level / 100 >= TARGET_LUX),
        100,
    )


def simulate(scenario):
    """Смоделировать показания, регулировку и энергопотребление за 60 минут."""
    history = []
    for zone, (watts, full_lux, daylight, intervals) in ZONES.items():
        level, absence = 0, 5
        for minute in range(60):
            occupied = any(start <= minute < end for start, end in intervals)
            absence = 0 if occupied else absence + 1
            period = 0 if minute < 20 else 1 if minute < 45 else 2
            natural_lux = daylight[period]
            sensor_ok = not (scenario == "fault" and zone == "A101" and 10 <= minute < 20)
            # Датчик видит дневной свет и вклад светильника до команды.
            reading = natural_lux + full_lux * level / 100 if sensor_ok else None
            # Диммер меняет яркость, которую датчик учтёт на следующем шаге.
            level = 100 if scenario == "always" else control_light(
                reading, absence, full_lux, level
            )
            history.append({
                "scenario": scenario,
                "minute": minute,
                "zone": zone,
                "occupied": int(occupied),
                "sensor_ok": int(sensor_ok),
                "level_percent": level,
                "total_lux": natural_lux + full_lux * level / 100,
                "energy_wh": watts * level / 100 / 60,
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
        energy = sum(row["energy_wh"] for row in rows)
        occupied = [row["total_lux"] for row in rows if row["occupied"]]
        below_target = sum(lux < TARGET_LUX for lux in occupied)
        print(f"{scenario}: энергия {energy:.2f} Вт·ч, "
              f"минимум в занятых зонах {min(occupied):.0f} лк, "
              f"зоно-минут ниже уставки {below_target}")
    if args.csv:
        with args.csv.open("w", encoding="utf-8-sig", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=log[0], delimiter=";")
            writer.writeheader()
            writer.writerows(log)


if __name__ == "__main__":
    main()
