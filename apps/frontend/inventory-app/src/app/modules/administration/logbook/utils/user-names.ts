import { createContext } from 'react';

/** Nombre de cada usuario conocido por las filas leídas, por su id. */
export const UserNamesContext = createContext<ReadonlyMap<string, string>>(
  new Map(),
);
