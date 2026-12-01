import { describe, expect, it } from 'vitest';
import { addDaysLocal, toLocalDateInput } from './localDate';
import { newRecordId } from './ids';
import { distanceMeters, hasClientLocation, isValidCoords } from './clientLocation';
import { mergeClientTasks } from './clientTasks';
import { clientMatches, sortClientsByName } from './clientSearch';
import { reconcileInteractions, reconcileTasks } from '../services/api';
import { Client, Interaction, SyncAction, Task, Visit } from '../types';

describe('fechas locales', () => {
  it('usa el día del teléfono y no el de UTC', () => {
    // 22:30 del 30/11 en el teléfono: toISOString() daría 2026-12-01 en UTC-4.
    const lateNight = new Date(2026, 10, 30, 22, 30);
    expect(toLocalDateInput(lateNight)).toBe('2026-11-30');
  });

  it('suma días respetando cambios de mes', () => {
    expect(addDaysLocal(2, new Date(2026, 10, 30, 23, 0))).toBe('2026-12-02');
  });
});

describe('identificadores', () => {
  it('no repite ids generados en el mismo milisegundo', () => {
    const ids = new Set(Array.from({ length: 500 }, () => newRecordId(1_800_000_000_000)));
    expect(ids.size).toBe(500);
    ids.forEach((id) => expect(Number.isSafeInteger(id)).toBe(true));
  });
});

describe('ubicación del cliente', () => {
  it('trata null y 0,0 como sin ubicación', () => {
    expect(hasClientLocation({ coords: null })).toBe(false);
    expect(hasClientLocation({ coords: { lat: 0, lon: 0 } })).toBe(false);
    expect(isValidCoords({ lat: -17.78, lon: -63.18 })).toBe(true);
  });

  it('calcula distancias en metros', () => {
    const d = distanceMeters({ lat: -17.78, lon: -63.18 }, { lat: -17.789, lon: -63.18 });
    expect(Math.round(d)).toBeGreaterThan(950);
    expect(Math.round(d)).toBeLessThan(1050);
  });
});

describe('búsqueda de clientes', () => {
  const make = (id: number, farmName: string, erpCode = '') => ({ id, farmName, name: farmName, erpCode } as unknown as Client);

  it('ordena alfabéticamente y busca sin importar tildes ni mayúsculas', () => {
    const clients = [make(1, 'Zapata'), make(2, 'Ángel Peña', '000777'), make(3, 'agrícola beta')];
    expect(sortClientsByName(clients).map((c) => c.id)).toEqual([3, 2, 1]);
    expect(clientMatches(clients[1], 'angel pena')).toBe(true);
    expect(clientMatches(clients[1], '0777')).toBe(true);
    expect(clientMatches(clients[0], 'beta')).toBe(false);
  });
});

describe('tareas del cliente', () => {
  it('une tareas de visitas antiguas con la tabla, priorizando la tabla', () => {
    const legacy: Task = { id: 1, description: 'Enviar cotización', dueDate: '2026-12-01', completed: false };
    const visits = [{ id: 10, clientId: 5, tasks: [legacy] } as unknown as Visit];
    const table: Task[] = [
      { ...legacy, clientId: 5, completed: true },
      { id: 2, clientId: 5, description: 'Llamar', dueDate: '2026-12-03', completed: false },
    ];
    const merged = mergeClientTasks(table, visits, 5);
    expect(merged).toHaveLength(2);
    expect(merged.find((t) => t.id === 1)?.completed).toBe(true);
    expect(merged[0].id).toBe(2); // pendientes primero
  });
});

describe('datos creados sin conexión', () => {
  const action = (type: SyncAction['type'], payload: unknown, timestamp = 1): SyncAction => ({ id: `${type}-${timestamp}`, type, payload, timestamp });

  it('conserva interacciones pendientes al leer desde la nube', () => {
    const cloud: Interaction[] = [{ id: 1, clientId: 1, date: '2026-11-01', type: 'Note', summary: 'a', details: '' }];
    const offline: Interaction = { id: 2, clientId: 1, date: '2026-11-30', type: 'Meeting', summary: 'b', details: '' };
    const result = reconcileInteractions(cloud, [action('CREATE_INTERACTION', offline)]);
    expect(result.map((i) => i.id)).toEqual([2, 1]);
  });

  it('conserva tareas pendientes y respeta borrados', () => {
    const cloud: Task[] = [
      { id: 1, description: 'x', dueDate: '', completed: false },
      { id: 2, description: 'y', dueDate: '', completed: false },
    ];
    const result = reconcileTasks(cloud, [
      action('UPDATE_TASK', { id: 3, description: 'nueva', dueDate: '', completed: false }, 1),
      action('DELETE_TASK', 2, 2),
    ]);
    expect(result.map((t) => t.id).sort()).toEqual([1, 3]);
  });
});
