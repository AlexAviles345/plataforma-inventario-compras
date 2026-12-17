// Datos de demostración para desarrollo (npm run seed:dev). Exclusivo de
// desarrollo local: no se importa desde producción. Las pruebas de integración
// usan el conjunto reducido de data.mjs.
export const demoPassword = "Demo-Segura-2026";

// Combinaciones de permisos por sistema: solo un sistema, ambos, administración
// de uno y operación del otro, acceso a la consola y cuentas inactivas.
export const users = [
  {
    email: "laura.mendez@example.com",
    givenNames: "Laura",
    firstSurname: "Méndez",
    secondSurname: "Ruiz",
    phone: "+52 777 310 1001",
    jobTitle: "Jefa de almacén",
    employeeNumber: "EMP-1001",
    assignments: [{ system: "INVENTORY", role: "INVENTORY_MANAGER" }],
  },
  {
    email: "fernando.ruiz@example.com",
    givenNames: "Fernando",
    firstSurname: "Ruiz",
    secondSurname: "Salas",
    jobTitle: "Auxiliar de almacén",
    employeeNumber: "EMP-1002",
    assignments: [{ system: "INVENTORY", role: "INVENTORY_MANAGER" }],
  },
  {
    email: "carlos.ortega@example.com",
    givenNames: "Carlos",
    firstSurname: "Ortega",
    secondSurname: "Lima",
    phone: "+52 777 310 2001",
    jobTitle: "Agente de compras",
    employeeNumber: "EMP-2001",
    assignments: [{ system: "PURCHASES", role: "PURCHASES_AGENT" }],
  },
  {
    email: "daniela.flores@example.com",
    givenNames: "Daniela",
    firstSurname: "Flores",
    secondSurname: "Pineda",
    jobTitle: "Compradora",
    employeeNumber: "EMP-2002",
    assignments: [{ system: "PURCHASES", role: "PURCHASES_AGENT" }],
  },
  {
    email: "ana.navarro@example.com",
    givenNames: "Ana Sofía",
    firstSurname: "Navarro",
    secondSurname: "Gil",
    phone: "+52 777 310 3001",
    jobTitle: "Coordinadora de operaciones",
    employeeNumber: "EMP-3001",
    assignments: [
      { system: "INVENTORY", role: "INVENTORY_MANAGER" },
      { system: "PURCHASES", role: "PURCHASES_AGENT" },
    ],
  },
  {
    email: "roberto.salgado@example.com",
    givenNames: "Roberto",
    firstSurname: "Salgado",
    jobTitle: "Gerente de almacén",
    employeeNumber: "EMP-1010",
    assignments: [{ system: "INVENTORY", role: "ADMIN" }],
  },
  {
    email: "patricia.vega@example.com",
    givenNames: "Patricia",
    firstSurname: "Vega",
    secondSurname: "Castro",
    phone: "+52 777 310 2010",
    jobTitle: "Gerente de compras",
    employeeNumber: "EMP-2010",
    assignments: [{ system: "PURCHASES", role: "ADMIN" }],
  },
  {
    email: "miguel.torres@example.com",
    givenNames: "Miguel Ángel",
    firstSurname: "Torres",
    secondSurname: "Aguilar",
    jobTitle: "Supervisor de logística",
    employeeNumber: "EMP-3010",
    assignments: [
      { system: "INVENTORY", role: "ADMIN" },
      { system: "PURCHASES", role: "PURCHASES_AGENT" },
    ],
  },
  {
    email: "sofia.ramirez@example.com",
    givenNames: "Sofía",
    firstSurname: "Ramírez",
    secondSurname: "León",
    jobTitle: "Analista de abastecimiento",
    employeeNumber: "EMP-3011",
    assignments: [
      { system: "INVENTORY", role: "INVENTORY_MANAGER" },
      { system: "PURCHASES", role: "ADMIN" },
    ],
  },
  {
    email: "jorge.castillo@example.com",
    givenNames: "Jorge",
    firstSurname: "Castillo",
    secondSurname: "Mora",
    phone: "+52 777 310 9001",
    jobTitle: "Director de operaciones",
    employeeNumber: "EMP-9001",
    assignments: [
      { system: "INVENTORY", role: "ADMIN" },
      { system: "PURCHASES", role: "ADMIN" },
    ],
    consoleAccess: true,
  },
  {
    email: "elena.morales@example.com",
    givenNames: "Elena",
    firstSurname: "Morales",
    jobTitle: "Agente de compras",
    employeeNumber: "EMP-2003",
    assignments: [{ system: "PURCHASES", role: "PURCHASES_AGENT" }],
    inactive: true,
  },
  {
    email: "raul.dominguez@example.com",
    givenNames: "Raúl",
    firstSurname: "Domínguez",
    secondSurname: "Peña",
    jobTitle: "Auxiliar de almacén",
    employeeNumber: "EMP-1003",
    assignments: [{ system: "INVENTORY", role: "INVENTORY_MANAGER" }],
    inactive: true,
  },
];

// Existencias altas, bajas (5 o menos), agotadas y productos descontinuados.
export const products = [
  {
    sku: "LAP-14-I5",
    name: "Laptop empresarial 14 pulgadas Core i5 16 GB",
    stockOnHand: 24,
  },
  {
    sku: "LAP-15-I7",
    name: "Laptop de alto rendimiento 15.6 pulgadas Core i7 32 GB",
    stockOnHand: 9,
  },
  {
    sku: "DSK-MINI-I5",
    name: "Equipo de escritorio compacto Core i5",
    stockOnHand: 14,
  },
  { sku: "MON-24-FHD", name: "Monitor 24 pulgadas Full HD", stockOnHand: 40 },
  { sku: "MON-27-QHD", name: "Monitor 27 pulgadas QHD", stockOnHand: 7 },
  {
    sku: "MON-34-UW",
    name: "Monitor ultrapanorámico 34 pulgadas",
    stockOnHand: 2,
  },
  {
    sku: "TEC-INAL-ES",
    name: "Teclado inalámbrico en español",
    stockOnHand: 65,
  },
  { sku: "MOU-ERGO", name: "Mouse ergonómico inalámbrico", stockOnHand: 4 },
  {
    sku: "COMBO-TM",
    name: "Combo de teclado y mouse alámbrico",
    stockOnHand: 120,
  },
  { sku: "DOCK-USBC", name: "Estación de conexión USB-C", stockOnHand: 0 },
  { sku: "SSD-1TB-NVME", name: "Unidad SSD NVMe 1 TB", stockOnHand: 31 },
  { sku: "SSD-500-SATA", name: "Unidad SSD SATA 500 GB", stockOnHand: 18 },
  { sku: "RAM-16-DDR4", name: "Memoria RAM 16 GB DDR4", stockOnHand: 46 },
  { sku: "HDD-EXT-2TB", name: "Disco duro externo 2 TB", stockOnHand: 11 },
  { sku: "RTR-EMP-AX", name: "Router empresarial Wi-Fi 6", stockOnHand: 5 },
  {
    sku: "SW-24P-GB",
    name: "Switch administrable de 24 puertos",
    stockOnHand: 3,
  },
  {
    sku: "AP-WIFI6",
    name: "Punto de acceso Wi-Fi 6 para techo",
    stockOnHand: 12,
  },
  {
    sku: "CAB-UTP6-305",
    name: "Bobina de cable UTP categoría 6 de 305 m",
    stockOnHand: 8,
  },
  { sku: "CAB-HDMI-2M", name: "Cable HDMI de 2 m", stockOnHand: 150 },
  { sku: "UPS-1500", name: "No-break de 1500 VA", stockOnHand: 6 },
  {
    sku: "IMP-LAS-MONO",
    name: "Impresora láser monocromática",
    stockOnHand: 4,
  },
  {
    sku: "TON-LAS-NEG",
    name: "Tóner negro para impresora láser",
    stockOnHand: 0,
  },
  {
    sku: "HDS-USB-NC",
    name: "Diadema USB con cancelación de ruido",
    stockOnHand: 27,
  },
  { sku: "CAM-WEB-1080", name: "Cámara web 1080p", stockOnHand: 19 },
  { sku: "PRY-FHD", name: "Proyector Full HD", stockOnHand: 1 },
  { sku: "TAB-10-64", name: "Tableta de 10 pulgadas 64 GB", stockOnHand: 10 },
  { sku: "LEC-COD-BAR", name: "Lector de código de barras", stockOnHand: 22 },
  {
    sku: "ETQ-TERM-4X6",
    name: "Rollo de etiquetas térmicas 4 x 6",
    stockOnHand: 300,
  },
  {
    sku: "CAB-VGA-15",
    name: "Cable VGA de 1.5 m (descontinuado)",
    stockOnHand: 5,
    inactive: true,
  },
  {
    sku: "MOU-BOLA",
    name: "Mouse de bola (descontinuado)",
    stockOnHand: 0,
    inactive: true,
  },
];

// Movimientos posteriores al alta. Solo se aplican a productos creados en la
// misma ejecución, así que repetir el seed no altera existencias editadas.
export const adjustments = [
  {
    sku: "LAP-14-I5",
    stockOnHand: 30,
    reason: "Recepción de mercancía del proveedor",
  },
  {
    sku: "LAP-14-I5",
    stockOnHand: 27,
    reason: "Envío a la sucursal Cuernavaca",
  },
  {
    sku: "MON-24-FHD",
    stockOnHand: 36,
    reason: "Asignación a personal de nuevo ingreso",
  },
  { sku: "MOU-ERGO", stockOnHand: 12, reason: "Recepción parcial de pedido" },
  { sku: "MOU-ERGO", stockOnHand: 4, reason: "Entrega a la mesa de ayuda" },
  {
    sku: "SSD-1TB-NVME",
    stockOnHand: 29,
    reason: "Merma: dos unidades dañadas en recepción",
  },
  {
    sku: "CAB-HDMI-2M",
    stockOnHand: 138,
    reason: "Instalación de salas de juntas",
  },
  { sku: "UPS-1500", stockOnHand: 5, reason: "Ajuste por inventario físico" },
  {
    sku: "TON-LAS-NEG",
    stockOnHand: 10,
    reason: "Recepción de mercancía del proveedor",
  },
  {
    sku: "TON-LAS-NEG",
    stockOnHand: 0,
    reason: "Consumo de las áreas administrativas",
  },
  { sku: "RAM-16-DDR4", stockOnHand: 50, reason: "Ajuste por conteo cíclico" },
  {
    sku: "LEC-COD-BAR",
    name: "Lector de código de barras inalámbrico",
    reason: "Corrección de la descripción",
  },
];

const NORTE = "Distribuidora Tecnológica del Norte";
const CENTRO = "Suministros Informáticos del Centro";
const BAJIO = "Redes y Conectividad del Bajío";
const MORELOS = "Papelería y Consumibles Morelos";
const OCCIDENTE = "Electrónica Industrial de Occidente";
const SURESTE = "Comercializadora Digital del Sureste";

// owner es el índice del usuario que la solicita; lines, [producto, cantidad,
// precio unitario]. revisedLines reemplaza las partidas antes de la transición
// para dejar historial de edición; reason es el motivo de la cancelación.
export const orders = [
  {
    owner: 2,
    supplierName: NORTE,
    status: "SUBMITTED",
    lines: [
      [0, 10, "18500.00"],
      [3, 10, "3150.00"],
    ],
  },
  {
    owner: 2,
    supplierName: CENTRO,
    status: "SUBMITTED",
    lines: [
      [6, 30, "620.00"],
      [7, 20, "455.50"],
    ],
  },
  {
    owner: 2,
    supplierName: BAJIO,
    status: "DRAFT",
    lines: [
      [14, 3, "5890.00"],
      [16, 6, "3420.00"],
    ],
  },
  {
    owner: 2,
    supplierName: NORTE,
    status: "CANCELLED",
    lines: [[1, 2, "31200.00"]],
    reason: "El proveedor no garantiza la fecha de entrega",
  },
  {
    owner: 3,
    supplierName: MORELOS,
    status: "SUBMITTED",
    lines: [
      [21, 25, "1180.00"],
      [27, 40, "285.00"],
    ],
  },
  {
    owner: 3,
    supplierName: CENTRO,
    status: "SUBMITTED",
    lines: [
      [10, 15, "1350.25"],
      [11, 20, "780.00"],
      [12, 25, "910.00"],
    ],
    revisedLines: [
      [10, 12, "1350.25"],
      [11, 20, "765.00"],
      [12, 25, "910.00"],
    ],
  },
  {
    owner: 3,
    supplierName: OCCIDENTE,
    status: "DRAFT",
    lines: [[19, 4, "4650.00"]],
  },
  {
    owner: 3,
    supplierName: MORELOS,
    status: "CANCELLED",
    lines: [[20, 2, "5299.00"]],
    reason: "Se consolidó en otra orden",
  },
  {
    owner: 4,
    supplierName: NORTE,
    status: "SUBMITTED",
    lines: [
      [2, 5, "14200.00"],
      [4, 5, "6890.00"],
    ],
  },
  {
    owner: 4,
    supplierName: BAJIO,
    status: "SUBMITTED",
    lines: [
      [15, 2, "9850.00"],
      [17, 4, "3190.00"],
    ],
  },
  {
    owner: 4,
    supplierName: SURESTE,
    status: "DRAFT",
    lines: [
      [25, 8, "4390.00"],
      [23, 10, "990.00"],
    ],
    revisedLines: [
      [25, 6, "4390.00"],
      [23, 12, "960.00"],
    ],
  },
  {
    owner: 6,
    supplierName: OCCIDENTE,
    status: "SUBMITTED",
    lines: [
      [9, 12, "2150.00"],
      [22, 20, "1249.90"],
    ],
  },
  {
    owner: 6,
    supplierName: NORTE,
    status: "DRAFT",
    lines: [
      [5, 3, "9480.00"],
      [24, 2, "11250.00"],
    ],
  },
  {
    owner: 6,
    supplierName: SURESTE,
    status: "CANCELLED",
    lines: [[26, 10, "1890.00"]],
    reason: "Cotización vencida",
  },
  {
    owner: 7,
    supplierName: CENTRO,
    status: "SUBMITTED",
    lines: [
      [8, 50, "349.00"],
      [18, 60, "129.90"],
    ],
  },
  {
    owner: 7,
    supplierName: BAJIO,
    status: "DRAFT",
    lines: [[17, 2, "3190.00"]],
  },
  {
    owner: 8,
    supplierName: MORELOS,
    status: "SUBMITTED",
    lines: [
      [27, 100, "279.00"],
      [21, 10, "1165.00"],
    ],
  },
  {
    owner: 8,
    supplierName: OCCIDENTE,
    status: "CANCELLED",
    lines: [[13, 6, "1540.00"]],
    reason: "Presupuesto reasignado al siguiente trimestre",
  },
  {
    owner: 8,
    supplierName: NORTE,
    status: "DRAFT",
    lines: [
      [0, 4, "18350.00"],
      [6, 4, "615.00"],
    ],
  },
  {
    owner: 9,
    supplierName: SURESTE,
    status: "SUBMITTED",
    lines: [
      [1, 3, "30990.00"],
      [25, 3, "4290.00"],
    ],
  },
  {
    owner: 9,
    supplierName: CENTRO,
    status: "DRAFT",
    lines: [
      [12, 10, "905.00"],
      [11, 10, "770.00"],
    ],
  },
  {
    owner: 9,
    supplierName: BAJIO,
    status: "CANCELLED",
    lines: [[14, 1, "5990.00"]],
    reason: "Se adquirió mediante contrato marco",
  },
];
