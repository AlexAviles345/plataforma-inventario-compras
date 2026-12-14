// Exclusivo de desarrollo y pruebas. No se importa desde producción.
export const demoPassword = "Demo-Segura-2026";
export const users = [
  {
    email: "inventario.demo@example.com",
    givenNames: "Laura",
    firstSurname: "Méndez",
    secondSurname: "Ruiz",
    jobTitle: "Jefa de almacén",
    employeeNumber: "DEMO-001",
    assignments: [{ system: "INVENTORY", role: "INVENTORY_MANAGER" }],
  },
  {
    email: "compras.demo@example.com",
    givenNames: "Carlos",
    firstSurname: "Ortega",
    phone: "777 100 2000",
    jobTitle: "Agente de compras",
    employeeNumber: "DEMO-002",
    assignments: [{ system: "PURCHASES", role: "PURCHASES_AGENT" }],
  },
  {
    email: "operaciones.demo@example.com",
    givenNames: "Ana Sofía",
    firstSurname: "Navarro",
    secondSurname: "Gil",
    jobTitle: "Coordinadora de operaciones",
    assignments: [
      { system: "INVENTORY", role: "INVENTORY_MANAGER" },
      { system: "PURCHASES", role: "PURCHASES_AGENT" },
    ],
  },
  {
    email: "inactivo.demo@example.com",
    givenNames: "Usuario",
    firstSurname: "Inactivo",
    assignments: [{ system: "INVENTORY", role: "INVENTORY_MANAGER" }],
    inactive: true,
  },
];
export const products = [
  {
    sku: "DEMO-LAPTOP-14",
    name: "Laptop empresarial 14 pulgadas",
    stockOnHand: 18,
  },
  { sku: "DEMO-MONITOR-27", name: "Monitor 27 pulgadas QHD", stockOnHand: 8 },
  { sku: "DEMO-TECLADO", name: "Teclado inalámbrico", stockOnHand: 35 },
  { sku: "DEMO-MOUSE", name: "Mouse ergonómico", stockOnHand: 3 },
  { sku: "DEMO-DOCK-USB", name: "Estación de conexión USB-C", stockOnHand: 0 },
  { sku: "DEMO-SSD-1TB", name: "Unidad SSD 1 TB", stockOnHand: 12 },
  { sku: "DEMO-ROUTER", name: "Router empresarial", stockOnHand: 5 },
  {
    sku: "DEMO-CABLE-HDMI",
    name: "Cable HDMI descontinuado",
    stockOnHand: 4,
    inactive: true,
  },
];
// Los nombres reservados permiten reconocer las órdenes incluso después de
// vencer la retención de Idempotency-Key o de ejecutar el comando desde otro PC.
export const orders = [
  {
    supplierName: "Distribuidora Norte · Demo 01",
    owner: 1,
    status: "DRAFT",
    lines: [
      [0, 2, "18500.50"],
      [1, 2, "4200.00"],
    ],
  },
  {
    supplierName: "Periféricos Centro · Demo 02",
    owner: 2,
    status: "DRAFT",
    lines: [
      [2, 10, "650.00"],
      [3, 10, "450.50"],
    ],
  },
  {
    supplierName: "Tecnología del Bajío · Demo 03",
    owner: 1,
    status: "SUBMITTED",
    lines: [
      [4, 4, "1850.00"],
      [5, 6, "1300.25"],
    ],
  },
  {
    supplierName: "Distribuidora Norte · Demo 04",
    owner: 2,
    status: "SUBMITTED",
    lines: [
      [0, 3, "18100.00"],
      [6, 2, "2800.00"],
    ],
  },
  {
    supplierName: "Periféricos Centro · Demo 05",
    owner: 1,
    status: "CANCELLED",
    lines: [[3, 5, "499.00"]],
  },
  {
    supplierName: "Tecnología del Bajío · Demo 06",
    owner: 2,
    status: "CANCELLED",
    lines: [[5, 4, "1399.90"]],
  },
];
