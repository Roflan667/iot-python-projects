"use strict";

const IotModels = (() => {
  function climate({scenario, occupants, limit}) {
    let temperature = 22;
    let co2 = 600;
    let fan = false;
    let energy = 0;
    return Array.from({length: 60}, (_, minute) => {
      const people = minute >= 5 && minute < 45 ? occupants : 0;
      const sensorOk = !(scenario === "fault" && minute >= 8 && minute < 18);
      const temperatureIn = sensorOk ? temperature : null;
      const co2In = sensorOk ? co2 : null;
      let decision = "Сохранить состояние";
      if (scenario === "always") {
        fan = true;
        decision = "Постоянная вентиляция";
      } else if (!sensorOk) {
        fan = true;
        decision = "Включить резервную вентиляцию";
      } else if (temperatureIn >= 26 || co2In >= limit) {
        fan = true;
        decision = "Включить по порогу";
      } else if (temperatureIn <= 24.5 && co2In <= limit - 120) {
        fan = false;
        decision = "Выключить по нижнему порогу";
      }
      const exchange = fan ? 0.082 : 0.010;
      temperature += 0.006 * people - exchange * (temperature - 19);
      co2 += 2 * people - exchange * (co2 - 450);
      energy += fan ? 45 / 60 : 0;
      return {minute, people, sensorOk, temperatureIn, co2In, decision,
        fan, temperature, co2, energy};
    });
  }

  const NORMAL = [1, 1, 0, 2, 1, 0, 1, 1, 0, 2, 1, 0];
  const PEAK = [1, 2, 3, 3, 2, 3, 1, 2, 2, 1, 2, 0];

  function parking({scenario, traffic, stay}) {
    const initial = [3, 4, 6, 7, 9, 10];
    const places = Array.from({length: 12}, (_, index) => initial[index] ?? null);
    let admittedTotal = 0;
    let refusedTotal = 0;
    const arrivals = scenario === "normal" ? NORMAL : PEAK;
    return arrivals.map((count, minute) => {
      let departures = 0;
      for (let index = 0; index < places.length; index++) {
        if (places[index] === minute) {
          places[index] = null;
          departures++;
        }
      }
      const failed = scenario === "fault" && minute >= 2 && minute < 8 ? 11 : -1;
      const free = places
        .flatMap((exit, index) => exit === null && index !== failed ? [index] : []);
      const requests = Math.round(count * traffic / 100);
      const assignments = free.slice(0, requests);
      assignments.forEach((index, request) => {
        places[index] = minute + stay + (minute + request) % 4;
      });
      const refused = requests - assignments.length;
      admittedTotal += assignments.length;
      refusedTotal += refused;
      return {minute, requests, departures, sensorOk: failed === -1,
        freeBefore: free.length, free: free.length - assignments.length,
        occupied: places.filter(exit => exit !== null).length,
        assignments: assignments.map(index => index + 1), admittedTotal, refusedTotal, refused,
        states: places.map((exit, index) => index === failed ? "unknown" :
          exit === null ? "free" : "occupied")};
    });
  }

  const ZONES = [
    ["A101", 42, 430, [270, 360, 160], [[5, 27], [35, 52]]],
    ["A102", 40, 400, [170, 250, 110], [[0, 18], [31, 50]]],
    ["B201", 38, 370, [60, 90, 25], [[12, 44]]],
    ["B202", 36, 350, [10, 30, 5], [[8, 22], [27, 40]]],
  ];
  const LEVELS = [0, 30, 70, 100];

  function lighting({scenario, target, daylight}) {
    const state = ZONES.map(() => ({level: 0, absence: 5}));
    let energy = 0;
    let belowTotal = 0;
    return Array.from({length: 60}, (_, minute) => {
      const period = minute < 20 ? 0 : minute < 45 ? 1 : 2;
      const zones = ZONES.map(([id, watts, fullLux, natural, schedule], index) => {
        const current = state[index];
        const present = schedule.some(([start, end]) => minute >= start && minute < end);
        current.absence = present ? 0 : current.absence + 1;
        const day = natural[period] * daylight / 100;
        const sensorOk = !(scenario === "fault" && id === "A101" && minute >= 10 && minute < 20);
        const reading = sensorOk ? day + fullLux * current.level / 100 : null;
        let decision;
        if (scenario === "always" || !sensorOk) {
          current.level = 100;
          decision = sensorOk ? "Постоянный свет" : "Резервная яркость";
        } else if (current.absence >= 5) {
          current.level = 0;
          decision = "Выключить в пустой зоне";
        } else {
          const daylightEstimate = Math.max(0, reading - fullLux * current.level / 100);
          current.level = LEVELS.find(value => daylightEstimate + fullLux * value / 100 >= target) ?? 100;
          decision = "Подобрать яркость по уставке";
        }
        const lux = day + fullLux * current.level / 100;
        const used = watts * current.level / 100 / 60;
        energy += used;
        if (present && lux < target) belowTotal++;
        return {id, present, sensorOk, reading, decision, level: current.level, lux, used};
      });
      return {minute, zones, energy, belowTotal};
    });
  }

  return {climate, parking, lighting};
})();

if (typeof module !== "undefined") module.exports = IotModels;
