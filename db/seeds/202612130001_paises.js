/**
 * Semilla con 12 países.
 * Es idempotente: solo inserta si la tabla está vacía, de modo que los datos
 * creados o modificados por el usuario sobreviven a `docker compose down/up`.
 */
const paises = [
  { nombre: 'Ecuador', continente: 'América', capital: 'Quito', poblacion: 18001000 },
  { nombre: 'Colombia', continente: 'América', capital: 'Bogotá', poblacion: 52200000 },
  { nombre: 'Perú', continente: 'América', capital: 'Lima', poblacion: 34000000 },
  { nombre: 'Argentina', continente: 'América', capital: 'Buenos Aires', poblacion: 46600000 },
  { nombre: 'Chile', continente: 'América', capital: 'Santiago', poblacion: 19600000 },
  { nombre: 'México', continente: 'América', capital: 'Ciudad de México', poblacion: 129000000 },
  { nombre: 'España', continente: 'Europa', capital: 'Madrid', poblacion: 48500000 },
  { nombre: 'Francia', continente: 'Europa', capital: 'París', poblacion: 68200000 },
  { nombre: 'Alemania', continente: 'Europa', capital: 'Berlín', poblacion: 84500000 },
  { nombre: 'Japón', continente: 'Asia', capital: 'Tokio', poblacion: 124000000 },
  { nombre: 'Canadá', continente: 'América', capital: 'Ottawa', poblacion: 41000000 },
  { nombre: 'Australia', continente: 'Oceanía', capital: 'Canberra', poblacion: 27000000 }
];

exports.seed = async function seed(knex) {
  const fila = await knex('pais').count({ total: '*' }).first();
  const total = Number(fila.total);

  if (total === 0) {
    await knex('pais').insert(paises);
    console.log(`[seed] ${paises.length} países insertados`);
  } else {
    console.log(`[seed] La tabla pais ya tiene ${total} registros; no se sobrescribe`);
  }
};
