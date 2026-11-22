CREATE DATABASE ingestion_db;
CREATE DATABASE storage_db;
CREATE DATABASE alert_db;

\connect storage_db

CREATE EXTENSION IF NOT EXISTS timescaledb;