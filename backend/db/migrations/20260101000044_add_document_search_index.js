export async function up(knex) {
  const hasDocs = await knex.schema.hasTable('attachment_texts');
  const hasTranscripts = await knex.schema.hasTable('transcripts');
  if (hasDocs) {
    const [rows] = await knex.raw("SHOW INDEX FROM attachment_texts WHERE Key_name = 'ft_attachment_texts_content'");
    if (!rows.length) {
      await knex.raw('SET SESSION innodb_ft_enable_stopword = OFF');
      await knex.raw('ALTER TABLE attachment_texts ADD FULLTEXT INDEX ft_attachment_texts_content (content) WITH PARSER ngram');
    }
  }
  if (hasTranscripts) {
    const [rows] = await knex.raw("SHOW INDEX FROM transcripts WHERE Key_name = 'ft_transcripts_content'");
    if (!rows.length) {
      await knex.raw('SET SESSION innodb_ft_enable_stopword = OFF');
      await knex.raw('ALTER TABLE transcripts ADD FULLTEXT INDEX ft_transcripts_content (content) WITH PARSER ngram');
    }
  }
}
export async function down(knex) {
  for (const [table, index] of [['attachment_texts', 'ft_attachment_texts_content'], ['transcripts', 'ft_transcripts_content']]) {
    if (!(await knex.schema.hasTable(table))) continue;
    const [rows] = await knex.raw(`SHOW INDEX FROM ${table} WHERE Key_name = '${index}'`);
    if (rows.length) await knex.raw(`ALTER TABLE ${table} DROP INDEX ${index}`);
  }
}
