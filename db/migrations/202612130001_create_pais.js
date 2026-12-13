/**
 * Tabla `pais`.
 * La estructura se crea ÚNICAMENTE mediante migraciones de Knex.
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('pais', (tabla) => {
    tabla.increments('id').primary();
    tabla.string('nombre', 100).notNullable().unique();
    tabla.string('continente', 50).notNullable();
    tabla.string('capital', 100).notNullable();
    tabla.integer('poblacion').notNullable().unsigned();
    tabla.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    tabla.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('pais');
};
