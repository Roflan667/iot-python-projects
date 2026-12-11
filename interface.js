"use strict";

const projects = {
  climate: {
    title: "Управление микроклиматом",
    intro: "Модель аудитории с контролем температуры, CO₂ и вентиляции.",
    object: "Учебная аудитория · температура и качество воздуха меняются каждую минуту",
    display: "Концентрация CO₂", description: "Измерения и расчёт по всему сценарию, ppm",
    scenarios: [["auto", "Автоматическая вентиляция"], ["always", "Вентиляция постоянно"], ["fault", "Сбой датчика"]],
    parameters: [
      {key: "occupants", name: "Людей в аудитории", value: 20, min: 0, max: 40, step: 1, unit: " чел."},
      {key: "limit", name: "Порог включения по CO₂", value: 900, min: 600, max: 1300, step: 50, unit: " ppm"},
    ],
  },
  parking: {
    title: "Умная парковка",
    intro: "Модель въезда и распределения 12 машиномест.",
    object: "Парковка · после въезда и выезда меняется число свободных мест",
    display: "Схема парковки", description: "Состояние каждого места на выбранной минуте",
    scenarios: [["normal", "Обычный поток"], ["peak", "Пиковый поток"], ["fault", "Пиковый поток со сбоем"]],
    parameters: [
      {key: "traffic", name: "Интенсивность потока", value: 100, min: 25, max: 200, step: 25, unit: "%"},
      {key: "stay", name: "Базовое время стоянки", value: 4, min: 2, max: 8, step: 1, unit: " мин"},
    ],
  },
  lighting: {
    title: "Освещение университета",
    intro: "Модель четырёх учебных зон с регулировкой света по присутствию и освещённости.",
    object: "Четыре учебные зоны · следующий замер учитывает установленную яркость",
    display: "Учебные зоны", description: "Фактическая освещённость и команда светильнику",
    scenarios: [["auto", "Автоматическое регулирование"], ["always", "Постоянная яркость 100%"], ["fault", "Сбой датчика в A101"]],
    parameters: [
      {key: "target", name: "Целевая освещённость", value: 300, min: 150, max: 650, step: 25, unit: " лк"},
      {key: "daylight", name: "Дневной свет", value: 100, min: 0, max: 150, step: 10, unit: "%"},
    ],
  },
};

const settings = Object.fromEntries(Object.entries(projects).map(([name, project]) => [
  name, {scenario: project.scenarios[0][0], minute: 0,
    ...Object.fromEntries(project.parameters.map(p => [p.key, p.value]))},
]));

const get = id => document.getElementById(id);
const print = (number, digits = 0) => number.toLocaleString("ru-RU", {
  minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false,
});

let active;
let rows;
let player = null;

function metric(label, value, unit, detail) {
  return {label, value, unit, detail};
}

function currentMetrics(row) {
  if (active === "climate") {
    return [
      metric("Температура", print(row.temperature, 1), "°C", "В аудитории"),
      metric("Концентрация CO₂", print(row.co2), "ppm", "После команды"),
      metric("Вентиляция", row.fan ? "Вкл." : "Выкл.", "", row.people + " чел. в аудитории"),
      metric("Энергия", print(row.energy, 2), "Вт·ч", "С начала опыта"),
    ];
  }
  if (active === "parking") {
    return [
      metric("Свободно", row.free, "из 12", "Подтверждено датчиками"),
      metric("Занято", row.occupied, "из 12", "Фактически в модели"),
      metric("Допущено", row.admittedTotal, "", "С начала опыта"),
      metric("Отказано", row.refusedTotal, "", "С начала опыта"),
    ];
  }
  const occupied = row.zones.filter(zone => zone.present);
  const lit = row.zones.filter(zone => zone.level > 0);
  return [
    metric("Занятые зоны", occupied.length, "из 4", "Есть люди"),
    metric("Свет включён", lit.length, "из 4", "Яркость выше 0%"),
    metric("Энергия", print(row.energy, 2), "Вт·ч", "С начала опыта"),
    metric("Ниже уставки", row.belowTotal, "зоно-мин", "Только занятые зоны"),
  ];
}

function setPill(message, warning) {
  const pill = get("display-status");
  pill.textContent = message;
  pill.classList.toggle("alert", warning);
}

function renderPlot() {
  const canvas = get("plot");
  if (!canvas || !rows?.length) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width) return;
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * scale);
  canvas.height = Math.round(rect.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  const minValue = Math.min(...rows.map(row => row.co2), settings.climate.limit);
  const maxValue = Math.max(...rows.map(row => row.co2), settings.climate.limit);
  const interval = maxValue - minValue > 1000 ? 400 : 200;
  const low = Math.floor(minValue / interval) * interval;
  const high = Math.max(low + interval * 2, Math.ceil(maxValue / interval) * interval);
  const left = 42, right = rect.width - 13, top = 10, bottom = rect.height - 24;
  const x = minute => left + minute / (rows.length - 1) * (right - left);
  const y = value => bottom - (value - low) / (high - low) * (bottom - top);
  ctx.font = "11px Segoe UI, sans-serif";
  ctx.fillStyle = "#526674";
  ctx.strokeStyle = "#dce7e9";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let level = low; level <= high; level += interval) {
    ctx.beginPath();
    ctx.moveTo(left, y(level));
    ctx.lineTo(right, y(level));
    ctx.stroke();
    ctx.fillText(String(level), left - 7, y(level));
  }
  ctx.textAlign = "center";
  for (const minute of [0, 15, 30, 45, 59]) {
    ctx.fillText(String(minute), x(minute), bottom + 14);
  }
  ctx.strokeStyle = "#a76a30";
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  const threshold = y(settings.climate.limit);
  ctx.moveTo(left, threshold);
  ctx.lineTo(right, threshold);
  ctx.stroke();
  ctx.setLineDash([]);

  const minute = settings.climate.minute;
  function line(end, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x(0), y(rows[0].co2));
    for (let i = 1; i <= end; i++) ctx.lineTo(x(i), y(rows[i].co2));
    ctx.stroke();
  }
  line(rows.length - 1, "#a4c6bd", 2);
  line(minute, "#08735c", 2.5);
  ctx.beginPath();
  ctx.fillStyle = "#08735c";
  ctx.arc(x(minute), y(rows[minute].co2), 5, 0, Math.PI * 2);
  ctx.fill();
  canvas.setAttribute("aria-label", "График CO₂, текущая минута " + minute +
    ", концентрация " + print(rows[minute].co2) + " ppm");
}

const slotLabels = {free: "Свободно", occupied: "Занято", unknown: "Нет данных"};

function renderParking(row) {
  get("display-body").innerHTML =
    '<div class="slots" aria-label="Двенадцать мест">' +
    row.states.map((state, i) => `<div class="slot ${state}"><b>${i + 1}</b>${slotLabels[state]}</div>`).join("") +
    '</div><div class="legend">' +
    Object.entries(slotLabels).map(([state, label]) => `<span><i class="key ${state}"></i>${label}</span>`).join("") +
    "</div>";
  setPill(row.sensorOk ? (row.free ? "Есть места" : "Мест нет") : "Сбой датчика № 12", !row.sensorOk);
}

function renderLighting(row) {
  get("display-body").innerHTML = '<div class="zones">' + row.zones.map(zone => {
    const status = zone.sensorOk ? (zone.present ? "Есть люди" : "Свободно") : "Сбой датчика";
    return `<div class="zone">
        <div class="zone-title">${zone.id}<small class="${zone.sensorOk ? "" : "warning"}">${status}</small></div>
        <div class="zone-values"><b>${print(zone.lux)} лк</b><span>${zone.level}%</span></div>
        <span class="bar" aria-label="Яркость ${zone.level}%"><i style="width:${zone.level}%"></i></span>
      </div>`;
  }).join("") + '</div><p class="course-note">Уставка ' + settings.lighting.target + ' лк для занятых зон</p>';
  const fault = row.zones.some(zone => !zone.sensorOk);
  const insufficient = row.zones.some(zone => zone.present && zone.lux < settings.lighting.target);
  setPill(fault ? "Резервная яркость" : insufficient ? "Ниже уставки" : "Датчики в норме", fault || insufficient);
}

function renderLoop(row) {
  let cells;
  if (active === "climate") {
    cells = [
      row.sensorOk ? print(row.temperatureIn, 1) + " °C · " + print(row.co2In) + " ppm" : "Датчик не передаёт показания",
      row.decision,
      row.fan ? "Вентилятор работает" : "Вентилятор выключен",
      print(row.temperature, 1) + " °C · " + print(row.co2) + " ppm после команды",
    ];
  } else if (active === "parking") {
    cells = [
      `Заявок ${row.requests} · выездов ${row.departures} · доступно ${row.freeBefore}`,
      row.assignments.length ? "Выбраны места " + row.assignments.join(", ") :
        row.requests ? "Отказ, доступных мест нет" : "Ожидать заявки",
      row.assignments.length ? "Шлагбаум разрешил " + row.assignments.length + " заезд." : "Шлагбаум закрыт",
      `Занято ${row.occupied} · подтверждённых свободных мест ${row.free}`,
    ];
  } else {
    const zone = row.zones[0];
    cells = [
      "A101 · " + (zone.present ? "есть люди" : "зона свободна") +
        (zone.sensorOk ? " · " + print(zone.reading) + " лк" : " · датчик недоступен"),
      zone.decision,
      "Диммер A101 · " + zone.level + "%",
      "Зона A101 · " + print(zone.lux) + " лк после команды",
    ];
  }
  const labels = ["Датчики и входы", "Решение контроллера", "Исполнительный блок", "Новое состояние"];
  get("loop-stages").innerHTML = labels.map((label, i) =>
    `<div><dt>${label}</dt><dd>${cells[i]}</dd></div>`).join("");
}

function renderFrame() {
  const minute = settings[active].minute;
  const row = rows[minute];
  get("metrics").innerHTML = currentMetrics(row).map(m =>
    `<article class="metric"><div class="metric-name">${m.label}</div>
      <div class="metric-value">${m.value} <small>${m.unit}</small></div>
      <div class="metric-detail">${m.detail}</div></article>`).join("");
  if (active === "climate") {
    setPill(row.sensorOk ? "Датчик в норме" : "Сбой датчика", !row.sensorOk);
    renderPlot();
  } else if (active === "parking") {
    renderParking(row);
  } else {
    renderLighting(row);
  }
  renderLoop(row);
  get("timeline").value = minute;
  get("time").textContent = `${minute} / ${rows.length - 1} мин`;
  get("step").disabled = minute === rows.length - 1;
}

function stop() {
  if (player !== null) clearInterval(player);
  player = null;
  get("play").textContent = "Запустить";
}

function calculate() {
  stop();
  rows = IotModels[active](settings[active]);
  get("timeline").max = rows.length - 1;
  renderFrame();
}

function activate() {
  const hash = location.hash.slice(1);
  active = Object.prototype.hasOwnProperty.call(projects, hash) ? hash : "climate";
  const project = projects[active];
  const current = settings[active];
  for (const link of document.querySelectorAll("[data-project]")) {
    if (link.dataset.project === active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  get("title").textContent = project.title;
  get("intro").textContent = project.intro;
  get("display-title").textContent = project.display;
  get("display-description").textContent = project.description;
  get("loop-object").textContent = project.object;
  get("scenario").innerHTML = project.scenarios.map(([value, label]) =>
    `<option value="${value}">${label}</option>`).join("");
  get("scenario").value = current.scenario;
  get("parameters").innerHTML = project.parameters.map(p => `
    <div class="field">
      <label for="${p.key}">${p.name} <output id="${p.key}-value">${current[p.key]}${p.unit}</output></label>
      <input id="${p.key}" name="${p.key}" type="range"
        min="${p.min}" max="${p.max}" step="${p.step}" value="${current[p.key]}">
    </div>
  `).join("");
  get("display-body").innerHTML = active === "climate"
    ? '<canvas id="plot" role="img"></canvas><div class="legend"><span>● Выполненные шаги</span><span>─ Расчёт</span><span>┄ Порог включения</span></div>' : "";
  calculate();
}

function exportRows() {
  const scenario = settings[active].scenario;
  let headings;
  let values;
  if (active === "climate") {
    headings = ["minute", "people", "sensor_ok", "fan_on", "temperature_c", "co2_ppm", "energy_wh"];
    values = rows.map(r => [r.minute, r.people, +r.sensorOk, +r.fan, print(r.temperature, 2),
      print(r.co2, 1), print(r.energy, 2)]);
  } else if (active === "parking") {
    headings = ["minute", "arrivals", "admitted", "refused", "departures", "occupied", "confirmed_free",
      "unavailable_sensors", "assigned_places"];
    values = rows.map(r => [r.minute, r.requests, r.assignments.length, r.refused, r.departures,
      r.occupied, r.free, +!r.sensorOk, r.assignments.join(" ")]);
  } else {
    headings = ["minute", "zone", "occupied", "sensor_ok", "level_percent", "total_lux", "energy_wh"];
    values = rows.flatMap(r => r.zones.map(z => [r.minute, z.id, +z.present, +z.sensorOk,
      z.level, print(z.lux, 1), print(z.used, 3)]));
  }
  const csv = [["scenario", ...headings], ...values.map(row => [scenario, ...row])]
    .map(row => row.join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff", csv, "\r\n"], {type: "text/csv;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = active + "-" + scenario + ".csv";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

get("settings").addEventListener("submit", event => event.preventDefault());
get("settings").addEventListener("input", ({target}) => {
  const current = settings[active];
  if (target.name === "scenario") current.scenario = target.value;
  else {
    const parameter = projects[active].parameters.find(p => p.key === target.name);
    if (!parameter) return;
    current[parameter.key] = target.valueAsNumber;
    get(parameter.key + "-value").textContent = target.value + parameter.unit;
  }
  current.minute = 0;
  calculate();
});
get("timeline").addEventListener("input", ({target}) => {
  stop();
  settings[active].minute = target.valueAsNumber;
  renderFrame();
});
get("step").addEventListener("click", () => {
  stop();
  settings[active].minute++;
  renderFrame();
});
get("reset").addEventListener("click", () => {
  stop();
  settings[active].minute = 0;
  renderFrame();
});
get("play").addEventListener("click", () => {
  if (player !== null) {
    stop();
    return;
  }
  if (settings[active].minute === rows.length - 1) {
    settings[active].minute = 0;
    renderFrame();
  }
  get("play").textContent = "Пауза";
  player = setInterval(() => {
    settings[active].minute++;
    renderFrame();
    if (settings[active].minute === rows.length - 1) stop();
  }, 360);
});
get("export").addEventListener("click", exportRows);
window.addEventListener("hashchange", activate);
new ResizeObserver(() => {
  if (active === "climate") renderPlot();
}).observe(get("display-body"));
activate();
