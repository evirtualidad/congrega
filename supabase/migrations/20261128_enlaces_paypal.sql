-- Enlaces de pago de PayPal por paquete (1, 6 y 12 meses). Solo los usa el portal.
alter table paquetes add column if not exists enlace_1m text, add column if not exists enlace_6m text, add column if not exists enlace_12m text;
update paquetes set enlace_1m = 'https://www.paypal.com/ncp/payment/PWECFNHGZ2NUS' where clave = 'vela';
update paquetes set enlace_1m = 'https://www.paypal.com/ncp/payment/QBQWK8ZTWW636' where clave = 'antorcha';
update paquetes set enlace_1m = 'https://www.paypal.com/ncp/payment/XSUHGF49YQL3W' where clave = 'faro';
update paquetes set enlace_1m = 'https://www.paypal.com/ncp/payment/KCFNPN86Z3U6S' where clave = 'sol';
update paquetes set enlace_6m = 'https://www.paypal.com/ncp/payment/TQ6LAMLAB72PU', enlace_12m = 'https://www.paypal.com/ncp/payment/QJNYBX7UWSY3G';
