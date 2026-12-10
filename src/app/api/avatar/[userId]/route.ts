import { NextResponse, type NextRequest } from "next/server";

/**
 * У-389: превью аватара 64×64 WebP с `Cache-Control: immutable`.
 *
 * Раньше клиент скачивал полный файл аватара (до 2 МБ JPEG/PNG) отдельным
 * fetch'ем с Bearer, превращал его в object URL и держал в памяти вкладки:
 * на каждой полной загрузке страницы это десятки килобайт ради кружка 44 px.
 *
 * Здесь тот же приватный avatar-эндпоинт воркера читается один раз на сервере,
 * уменьшается до 64×64 и отдаётся как WebP. Браузер кэширует ответ надолго,
 * потому что URL версионирован (`?v=` меняется при загрузке/удалении аватара
 * на этом устройстве). Ответ остаётся приватным: cookie пробрасывается в
 * воркер, который сам проверяет сессию и права.
 */
export const runtime = "nodejs";
// Ответ зависит от cookie пользователя — кэш только в браузере.
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const THUMB_SIZE = 64;

export async function GET(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
  const { userId } = await context.params;
  if (!UUID.test(String(userId || ""))) {
    return NextResponse.json({ ok: false, error: { code: "VALIDATION", message: "Некорректный идентификатор пользователя" } }, { status: 422 });
  }

  const cookie = request.headers.get("cookie") || "";
  let upstream: Response;
  try {
    upstream = await fetch(`${request.nextUrl.origin}/api/v1/storage/avatar/${userId}`, {
      headers: cookie ? { cookie } : {},
      cache: "no-store",
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
  if (!upstream.ok) {
    // 404 — аватара нет: пусть клиент покажет инициалы, а не «битую» картинку.
    return new NextResponse(null, { status: upstream.status === 404 ? 404 : upstream.status });
  }

  const source = Buffer.from(await upstream.arrayBuffer());
  if (!source.byteLength) return new NextResponse(null, { status: 404 });

  let body: Uint8Array = source;
  let contentType = upstream.headers.get("content-type") || "image/jpeg";
  try {
    // sharp есть в рантайме Next (им же работает next/image). Если сборка его
    // не принесла — отдаём оригинал: превью не критично, битая страница — да.
    const { default: sharp } = await import("sharp");
    body = await sharp(source)
      .resize(THUMB_SIZE, THUMB_SIZE, { fit: "cover", position: "centre" })
      .webp({ quality: 80 })
      .toBuffer();
    contentType = "image/webp";
  } catch {
    /* без sharp — исходный файл с тем же immutable-кэшем */
  }

  return new NextResponse(body as unknown as BodyInit, {
    status: 200,
    headers: {
      "content-type": contentType,
      // URL версионирован `?v=` и меняется при загрузке/удалении аватара.
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
