// Identificadores numéricos generados en el teléfono (también sin conexión).
// Date.now() solo podía repetirse entre dos asesores que guardan en el mismo
// milisegundo y un upsert sobrescribía el registro ajeno. Se agregan tres
// dígitos aleatorios y un contador local: sigue siendo un entero seguro de JS
// (≈1,8e15 < 9e15) y cabe en BIGINT.

let lastId = 0;

export const newRecordId = (now: number = Date.now()): number => {
  const candidate = now * 1000 + Math.floor(Math.random() * 1000);
  lastId = candidate > lastId ? candidate : lastId + 1;
  return lastId;
};
