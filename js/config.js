// Generado por scripts/crear-codigo.mjs. Es público: la llave para firmar va cifrada con el código del organizador.
export const CANAL = {
  "topico": "gomita/liCac18qsSx3GcUu/estado",
  "publica": "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEkCFVIZZGuRwlOOnfGOOKRVSbatw3mY8939hcxlommbrZ5q7Rt194etiveO7OaWxqwIJUvWVjemflR3aVERXMnQ==",
  "candado": {
    "sal": "dgHnZjMICwCkyjZk6NDTWA==",
    "iv": "ooF2An513+7Wpe9g",
    "datos": "QkHlqqFdmTgy7I3PdZic8NNIwqZifI4WA33EA7ykIbjxlv4aLa27aF12CgVyO7DIPZbXulls9fSjlpvmbUkpBNUVH3iZs7bUzJOsQmrF4sQozF0l9SE6/6YULQpjNA+nv8OIuq916xNGR/rQYWFb3P8SSEqQ1G4wU3uxyssC/TEzTsPx2AP+gxZR1bD5XoLoTGHGTX8lH7Mcfw==",
    "vueltas": 600000
  }
};

// Servidores MQTT públicos, en orden de preferencia. El panel publica en todos; el público usa los dos primeros
// y deja el resto de reserva.
// EMQX va de último: entrega en vivo, pero a veces no guarda el último mensaje.
// Si cambias esta lista, cambia también connect-src en index.html y admin.html.
export const SERVIDORES = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
];
