import { Client } from '../types';

// Un solo Collator: `localeCompare` crea uno por comparación y con miles de
// clientes ordenar tardaba segundos en el teléfono.
const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

const displayName = (client: Client) => client.farmName || client.name || '';

export const sortClientsByName = (clients: Client[]): Client[] => {
  const keyed = clients.map((client) => ({ client, key: displayName(client) }));
  keyed.sort((a, b) => collator.compare(a.key, b.key));
  return keyed.map((item) => item.client);
};

const normalize = (value: string) => value
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase();

// Busca por nombre, finca, código o teléfono, sin importar tildes ni mayúsculas.
export const clientMatches = (client: Client, term: string): boolean => {
  const query = normalize(term.trim());
  if (!query) return true;
  return [client.farmName, client.name, client.erpCode, client.phone]
    .some((value) => value && normalize(value).includes(query));
};
