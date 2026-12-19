-- Fictional data for the bounded query example. Run only against a new H2 database.
CREATE TABLE orders (order_id INTEGER, status VARCHAR(20), customer_id INTEGER);
INSERT INTO orders VALUES (101, 'OPEN', 42), (102, 'SHIPPED', 42), (103, 'CANCELLED', 43);
