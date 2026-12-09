-- Runs once on first container start (MySQL entrypoint executes this against
-- the database named by MYSQL_DATABASE).

CREATE TABLE IF NOT EXISTS items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(255) NOT NULL,
  description TEXT NULL,
  completed TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_items_completed (completed)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;

INSERT INTO items (title, description, completed)
VALUES
  ('Set up Docker Compose', 'Frontend, backend and MySQL start with one command.', 1),
  ('Build the React UI', 'React 19 + Vite talking to the Express API.', 1),
  ('Connect MySQL', 'mysql2 connection pool with retry on boot.', 0);
