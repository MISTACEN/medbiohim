export default function Page() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 32, lineHeight: 1.5 }}>
      <h1>MEDBIOHIM · GigaChat relay</h1>
      <p>Служебный прокси. Эндпоинты: POST /oauth, POST /chat/completions, GET /health.</p>
    </main>
  );
}
