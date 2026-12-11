"""Имитация управления вентиляцией учебной аудитории."""

import argparse
import csv
from pathlib import Path

SCENARIOS = ("auto", "always", "fault")
DURATION = 60
FAN_POWER_W = 45


def control_fan(reading, fan_on):
    """Выбрать команду по показаниям. При сбое включить вентиляцию."""
    if reading is None:
        return True
    temperature, co2 = reading
    if temperature >= 26 or co2 >= 900:
        return True
    if temperature <= 24.5 and co2 <= 780:
        return False
    return fan_on


def apply_ventilation(temperature, co2, occupants, fan_on):
    """Обновить свойства аудитории за одну минуту."""
    exchange = 0.082 if fan_on else 0.010
    temperature += 0.006 * occupants - exchange * (temperature - 19)
    co2 += 2.0 * occupants - exchange * (co2 - 450)
    return temperature, co2


def simulate(scenario):
    """Считать датчики, применить команду и записать результат каждого шага."""
    temperature, co2, fan_on = 22.0, 600.0, False
    history = []
    for minute in range(DURATION):
        occupants = 20 if 5 <= minute < 45 else 0
        sensor_ok = not (scenario == "fault" and 8 <= minute < 18)
        reading = (temperature, co2) if sensor_ok else None
        fan_on = scenario == "always" or control_fan(reading, fan_on)
        temperature, co2 = apply_ventilation(temperature, co2, occupants, fan_on)
        history.append({
            "scenario": scenario,
            "minute": minute,
            "occupants": occupants,
            "sensor_ok": int(sensor_ok),
            "fan_on": int(fan_on),
            "temperature_c": round(temperature, 2),
            "co2_ppm": round(co2, 1),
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
        fan_minutes = sum(row["fan_on"] for row in rows)
        max_co2 = max(row["co2_ppm"] for row in rows)
        max_temperature = max(row["temperature_c"] for row in rows)
        print(f"{scenario}: T макс. {max_temperature:.2f} °C, "
              f"CO₂ макс. {max_co2:.0f} ppm, "
              f"вентиляция {fan_minutes} мин, "
              f"энергия {fan_minutes * FAN_POWER_W / 60:.2f} Вт·ч")
    if args.csv:
        with args.csv.open("w", encoding="utf-8-sig", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=log[0], delimiter=";")
            writer.writeheader()
            writer.writerows(log)


if __name__ == "__main__":
    main()
