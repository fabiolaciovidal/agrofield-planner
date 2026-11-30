import { Task, Visit } from '../types';

// Las tareas antiguas vivían solo dentro de cada visita (visit.tasks); las
// nuevas también se guardan en la tabla de tareas. La ficha del cliente las
// muestra juntas y, si existe la versión de la tabla, esa manda (por ejemplo
// cuando se marcó como cumplida).
export const mergeClientTasks = (tableTasks: Task[], clientVisits: Visit[], clientId: number): Task[] => {
  const merged = new Map<number, Task>();
  clientVisits.forEach((visit) => (visit.tasks || []).forEach((task) => {
    merged.set(task.id, { ...task, clientId, visitId: task.visitId ?? visit.id });
  }));
  tableTasks.forEach((task) => merged.set(task.id, task));
  return [...merged.values()].sort(
    (a, b) => Number(a.completed) - Number(b.completed) || (a.dueDate || '').localeCompare(b.dueDate || ''),
  );
};
