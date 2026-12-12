-- PostgreSQL locking reads require UPDATE on at least one column.
GRANT UPDATE(healthy) ON chargers TO voltstop_app;
GRANT UPDATE(available) ON restaurants TO voltstop_app;
