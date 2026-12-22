import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
const session = {
  user: { id: "editor-fixture", login: "synthetic-editor", role: "EDITOR" },
  csrf_token: "csrf-fixture",
};
const job = {
  id: "job-fixture",
  display_name: "synthetic.mp4",
  status_history: [],
  status: "SAFE_BLOCKED",
  selected_features: ["FACE", "TEXT", "VOICE"],
  reporter_profile_id: "demo-reporter",
  created_at: "2026-12-09T12:00:00Z",
  expires_at: "2026-12-10T12:00:00Z",
  version: 1,
  metadata: {
    container: "mov,mp4",
    duration_ms: 1000,
    video_codec: "h264",
    audio_codec: "aac",
    width: 1280,
    height: 720,
  },
  demo: true,
  warning: "Pipeline anonimizacji nie jest gotowy. Eksport jest zablokowany.",
};
async function mockApi(page: Page, invalid = false) {
  let signedIn = false;
  let jobs: (typeof job)[] = [];
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me")
      return route.fulfill({
        status: signedIn ? 200 : 401,
        json: signedIn ? session : { detail: "Brak sesji" },
      });
    if (path === "/api/auth/login") {
      signedIn = true;
      return route.fulfill({ json: session });
    }
    if (path === "/api/auth/logout") {
      signedIn = false;
      return route.fulfill({ status: 204 });
    }
    if (path === "/api/health")
      return route.fulfill({ json: { status: "ok", api: "ok", db: "ok" } });
    if (path === "/api/reporter-profiles")
      return route.fulfill({
        json: {
          items: [
            {
              id: "demo-reporter",
              display_name: "Reporter demo — placeholder",
              is_placeholder: true,
            },
          ],
          total: 1,
        },
      });
    if (path === "/api/jobs" && route.request().method() === "POST") {
      expect(route.request().headers()["x-csrf-token"]).toBe("csrf-fixture");
      if (invalid)
        return route.fulfill({
          status: 422,
          json: { detail: "Plik nie ma poprawnej sygnatury." },
        });
      jobs = [job];
      return route.fulfill({ status: 201, json: job });
    }
    if (path.startsWith("/api/jobs/")) return route.fulfill({ json: job });
    if (path === "/api/jobs")
      return route.fulfill({ json: { items: jobs, total: jobs.length } });
    return route.fulfill({ status: 404 });
  });
}
async function loginFixture(page: Page) {
  await page.getByLabel("Login", { exact: true }).fill("synthetic-editor");
  await page
    .getByLabel("Hasło", { exact: true })
    .fill("synthetic-only-password");
  await page.getByLabel("Kod TOTP", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "Zaloguj się", exact: true }).click();
}
test("protected mask removal requires watching the clip, then a reason dialog", async ({
  page,
}) => {
  await mockApi(page);
  let imported = false;
  let polls = 0;
  const history = [
    "NEW",
    "VALIDATING",
    "QUEUED",
    "PROCESSING",
    "IN_REVIEW",
  ].map((status, index) => ({
    status,
    at: new Date(Date.UTC(2026, 11, 10, 12, 0, index)).toISOString(),
  }));
  const ready = {
    ...job,
    status: "IN_REVIEW",
    preview_available: true,
    processing_error: null,
    status_history: history,
    metadata: { ...job.metadata, duration_ms: 2000 },
    warning: "Syntetyczny draft, bez gwarancji jakości.",
  };
  const report = {
    job_id: job.id,
    version: 1,
    duration_ms: 2000,
    width: 1280,
    height: 720,
    media_type: "video/mp4",
    preview_url: `/jobs/${job.id}/preview`,
    events: [
      {
        id: "event-1",
        kind: "FACE",
        start_ms: 500,
        end_ms: 1500,
        bbox: { x: 10, y: 20, width: 80, height: 90 },
        track_id: "track-fixture",
        confidence: null,
        is_placeholder: true,
        adapter: "fixture-face",
      },
      {
        id: "safe-frame-rw05",
        kind: "FACE",
        start_ms: 1533,
        end_ms: 1810,
        bbox: { x: 0, y: 0, width: 1280, height: 720 },
        is_fail_safe: true,
        is_placeholder: false,
        adapter: "conservative-full-frame-on-uncertainty",
      },
      {
        id: "text-rw05",
        kind: "TEXT",
        start_ms: 350,
        end_ms: 970,
        bbox: { x: 150, y: 480, width: 180, height: 90 },
        is_placeholder: true,
        adapter: "fixture-text",
      },
      {
        id: "voice-rw05",
        kind: "VOICE",
        start_ms: 210,
        end_ms: 1240,
        is_placeholder: true,
        adapter: "fixture-voice",
      },
    ],
    adapters: [
      { name: "fixture-face", modality: "image", is_placeholder: true },
    ],
    demo: true,
    warning: ready.warning,
  };
  const media = await readFile("../demo_data/synthetic.mp4");
  await page.route("**/api/jobs**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/uncertainty/preview"))
      return route.fulfill({
        status: 200,
        contentType: "video/mp4",
        headers: {
          "X-Review-Receipt": `${Math.floor(Date.now() / 1000) + 900}.sig`,
        },
        body: media,
      });
    if (path.endsWith("/preview")) {
      const range = route.request().headers()["range"];
      if (range) {
        const parts = /^bytes=(\d+)-(\d*)$/.exec(range);
        if (!parts) return route.fulfill({ status: 416 });
        const start = Number(parts[1]);
        const end = parts[2]
          ? Math.min(Number(parts[2]), media.length - 1)
          : media.length - 1;
        return route.fulfill({
          status: 206,
          contentType: "video/mp4",
          headers: {
            "Content-Range": `bytes ${start}-${end}/${media.length}`,
            "Accept-Ranges": "bytes",
          },
          body: media.subarray(start, end + 1),
        });
      }
      return route.fulfill({
        contentType: "video/mp4",
        headers: { "Accept-Ranges": "bytes" },
        body: media,
      });
    }
    if (path.endsWith("/review")) return route.fulfill({ json: report });
    if (path === "/api/jobs" && route.request().method() === "POST") {
      imported = true;
      return route.fulfill({
        status: 201,
        json: {
          ...ready,
          status: "QUEUED",
          preview_available: false,
          status_history: history.slice(0, 3),
        },
      });
    }
    if (path === "/api/jobs") {
      if (!imported) return route.fulfill({ json: { items: [], total: 0 } });
      return route.fulfill({
        json: {
          items: [
            {
              ...ready,
              ...(polls < 2
                ? {
                    status: "PROCESSING",
                    preview_available: false,
                    status_history: history.slice(0, 4),
                  }
                : {}),
            },
          ],
          total: 1,
        },
      });
    }
    if (++polls === 1)
      return route.fulfill({
        json: {
          ...ready,
          status: "PROCESSING",
          preview_available: false,
          status_history: history.slice(0, 4),
        },
      });
    return route.fulfill({ json: ready });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await loginFixture(page);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Nowe zadanie" })
    .click();
  await page.getByLabel("Plik do importu").setInputFiles({
    name: "synthetic.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("mock upload"),
  });
  await page.getByRole("button", { name: "Rozpocznij anonimizację" }).click();
  await expect(
    page.getByRole("heading", { name: "Przetwarzanie materiału" }),
  ).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "Anonimizacja" }),
  ).toBeVisible({ timeout: 5000 });
  const player = page.getByLabel("Chroniony podgląd wersji roboczej", {
    exact: true,
  });
  await expect(player).toBeVisible({ timeout: 7000 });
  await expect(page.getByText("Pewność: brak oceny")).toHaveCount(0);
  await expect
    .poll(
      () =>
        player.evaluate((element) => (element as HTMLVideoElement).readyState),
      { timeout: 10000 },
    )
    .toBeGreaterThan(0);
  const protectedSegment = page.getByRole("button", {
    name: /Przejdź do Pełna maska/,
  });
  await protectedSegment.focus();
  await page.keyboard.press("Enter");
  await expect
    .poll(() =>
      player.evaluate((element) => (element as HTMLVideoElement).currentTime),
    )
    .toBeCloseTo(1.533, 3);
  await expect(page.locator(".timeline-selection")).toContainText(
    "Maska jest chroniona.",
  );
  await page.getByRole("button", { name: "Usuń", exact: true }).click();
  await page.getByLabel("Świeży kod TOTP").fill("123456");
  await page.getByRole("button", { name: "Otwórz chroniony fragment" }).click();
  await expect(page.locator(".editor-clip-status")).toBeVisible();
  await page.getByRole("button", { name: "Usuń", exact: true }).click();
  await page.getByRole("button", { name: "Odtwórz" }).click();
  await expect(page.locator(".editor-clip-status")).toContainText(
    "Klip odtworzony",
    { timeout: 15000 },
  );
  await page.getByRole("button", { name: "Zapisz wszystkie korekty" }).click();
  await expect(
    page.getByRole("dialog", { name: "Zapis wszystkich korekt" }),
  ).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Zapis wszystkich korekt" });
  await dialog
    .getByRole("button", { name: "Potwierdź i przelicz wersję" })
    .click();
  await expect(dialog.getByLabel(/Uzasadnienie/)).toBeFocused();
});
