import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const session = {
  user: { id: "editor-fixture", login: "synthetic-editor", role: "EDITOR" },
  csrf_token: "csrf-fixture",
};
const job = {
  id: "job-layout",
  display_name: "synthetic.mp4",
  status: "IN_REVIEW",
  status_history: [],
  selected_features: ["FACE", "TEXT"],
  reporter_profile_id: null,
  created_at: "2026-12-09T12:00:00Z",
  expires_at: "2099-12-10T12:00:00Z",
  version: 1,
  preview_available: true,
  processing_error: null,
  metadata: {
    container: "mov,mp4",
    duration_ms: 2000,
    video_codec: "h264",
    audio_codec: "aac",
    width: 1280,
    height: 720,
  },
  demo: true,
  warning: "Syntetyczny draft.",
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
  ],
  adapters: [{ name: "fixture-face", modality: "image", is_placeholder: true }],
  demo: true,
  warning: job.warning,
};

async function openEditor(page: Page) {
  const media = await readFile("../demo_data/synthetic.mp4");
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/me") return route.fulfill({ json: session });
    if (path.endsWith("/preview")) {
      const range = route.request().headers()["range"];
      if (range) {
        const parts = /^bytes=(\d+)-(\d*)$/.exec(range)!;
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
      return route.fulfill({ contentType: "video/mp4", body: media });
    }
    if (path.endsWith("/review")) return route.fulfill({ json: report });
    if (path.startsWith("/api/jobs/")) return route.fulfill({ json: job });
    if (path === "/api/jobs")
      return route.fulfill({ json: { items: [job], total: 1 } });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(`/materials/${job.id}`);
  const player = page.getByLabel("Chroniony podgląd wersji roboczej", {
    exact: true,
  });
  await expect(player).toBeVisible();
  await expect
    .poll(() => player.evaluate((v) => (v as HTMLVideoElement).readyState), {
      timeout: 10000,
    })
    .toBeGreaterThan(0);
  await page.locator(".editor-workspace").focus();
  return player;
}
const time = (player: ReturnType<Page["locator"]>) =>
  player.evaluate((v) => (v as HTMLVideoElement).currentTime);

test("keyboard shortcuts drive transport, volume, tools and zoom", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const player = await openEditor(page);
  await page.keyboard.press("End");
  await expect.poll(() => time(player)).toBeGreaterThan(1.9);
  await page.keyboard.press("Home");
  await expect.poll(() => time(player)).toBeLessThan(0.05);
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(() => time(player)).toBeCloseTo(1, 1);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => time(player)).toBeCloseTo(0.96, 1);
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("slider", { name: "Głośność" })).toHaveValue(
    "0.9",
  );
  await page.keyboard.press("m");
  await expect(page.getByRole("slider", { name: "Głośność" })).toHaveValue("0");
  await page.keyboard.press("m");
  await expect(page.getByRole("slider", { name: "Głośność" })).toHaveValue(
    "0.9",
  );
  await page.keyboard.press("b");
  await expect(page.getByRole("button", { name: "Rysuj" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("v");
  await expect(page.getByRole("button", { name: "Zaznacz" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("+");
  await expect(page.locator(".editor-zoom")).toContainText("2×");
  await page.keyboard.press("0");
  await expect(page.locator(".editor-zoom")).toContainText("1×");
  // maska: dodaj, przesuń w obrazie i w czasie, cofnij
  await page.keyboard.press("n");
  await expect(page.locator(".editor-mask-item")).toHaveCount(2);
  await page.keyboard.press("Alt+ArrowRight");
  await page.getByText("Zaawansowane współrzędne", { exact: true }).click();
  await expect(page.getByLabel("X (px)", { exact: true })).toHaveValue("1");
  await page.locator(".editor-workspace").focus();
  await page.keyboard.press("Alt+Shift+ArrowDown");
  await expect(page.getByLabel("Y (px)", { exact: true })).toHaveValue("10");
  await page.locator(".editor-workspace").focus();
  await page.keyboard.press("Control+z");
  await expect(page.getByLabel("Y (px)", { exact: true })).toHaveValue("0");
  await page.locator(".editor-workspace").focus();
  await page.keyboard.press("Delete");
  await expect(page.locator(".editor-mask-item")).toHaveCount(1);
  // zakres
  await page.keyboard.press("i");
  await expect(page.locator(".editor-marked-range")).toBeVisible();
  await page.keyboard.press("Shift+Escape");
  await expect(page.locator(".editor-marked-range")).toHaveCount(0);
  await page.keyboard.press("Shift+?");
  await expect(
    page.getByRole("dialog", { name: "Skróty klawiszowe" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("dock resizer trades space with the monitor; layout menu hides sections and persists", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openEditor(page);
  const dock = page.locator(".editor-dock");
  const screen = page.locator(".editor-screen");
  const dockBefore = (await dock.boundingBox())!.height;
  const screenBefore = (await screen.boundingBox())!.height;
  const handle = page.getByRole("separator", { name: "Wysokość osi czasu" });
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 80, { steps: 6 });
  await page.mouse.up();
  const dockAfter = (await dock.boundingBox())!.height;
  const screenAfter = (await screen.boundingBox())!.height;
  expect(dockAfter).toBeGreaterThan(dockBefore + 60);
  expect(screenAfter).toBeLessThan(screenBefore - 60);
  await handle.dblclick();
  expect((await dock.boundingBox())!.height).toBeCloseTo(dockBefore, 0);

  await page.getByRole("button", { name: "Widok i układ edytora" }).click();
  await page.getByRole("checkbox", { name: "Oś czasu (T)" }).uncheck();
  await expect(page.locator(".review-timeline")).toHaveCount(0);
  await page.getByRole("button", { name: "Po lewej" }).click();
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator(".editor-workspace")).toHaveAttribute(
    "data-side",
    "left",
  );
  await expect(page.locator(".review-timeline")).toHaveCount(0);
  await page.getByRole("button", { name: "Widok i układ edytora" }).click();
  await page.getByRole("button", { name: "Montaż", exact: true }).click();
  await expect(page.locator(".review-timeline")).toBeVisible();
});

test("decision lives in the toolbar, details and recovery in the more-menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  const header = page.locator(".editor-toolbar");
  await expect(
    header.getByRole("button", { name: "Zapisz wszystkie korekty" }),
  ).toBeVisible();
  await expect(
    header.getByRole("button", { name: "Zatwierdź wersję 1" }),
  ).toBeVisible();
  await expect(page.locator(".editor-properties")).not.toContainText(
    "Odzyskanie oryginału",
  );
  await expect(page.locator(".editor-properties")).not.toContainText(
    "Szczegóły materiału",
  );
  await page
    .locator(".editor-top")
    .getByRole("button", { name: "Więcej opcji materiału" })
    .click();
  await expect(
    page.getByRole("button", { name: "Odzyskaj oryginał" }),
  ).toBeVisible();
  await expect(page.getByText("Szczegóły materiału i retencja")).toBeVisible();
});

test("one player+timeline column: no duplicate scrubber, ±5 s, diagnostics in the side panel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await expect(
    page.getByRole("button", { name: "Dodaj lokalną maskę" }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Pozycja na osi czasu")).toHaveCount(0);
  await expect(
    page.getByRole("slider", { name: "Przewijanie odtwarzacza" }),
  ).toHaveCount(1);
  await expect(page.locator(".review-time")).toHaveCount(0);
  await expect(
    page
      .locator(".editor-dock")
      .getByRole("button", { name: "Przewiń o 5 sekund" }),
  ).toBeVisible();
  await expect(page.locator(".editor-dock .review-diagnostics")).toHaveCount(0);
  await expect(
    page.locator(".editor-properties .review-diagnostics"),
  ).toHaveCount(1);
  const toolbar = page.locator(".editor-toolbar");
  for (const name of ["Zaznacz", "Rysuj", "Cofnij", "Ponów", "Odrzuć zmiany"]) {
    await expect(toolbar.getByRole("button", { name })).toBeVisible();
  }
});

test("transport lives in the timeline panel, as overlay when it is hidden; no duplicates", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  const seek = page.getByRole("slider", { name: "Przewijanie odtwarzacza" });
  await expect(seek).toHaveCount(1);
  await expect(page.locator(".editor-dock .editor-transport")).toHaveCount(1);
  await expect(page.locator(".editor-monitor .editor-transport")).toHaveCount(
    0,
  );
  // play pomiędzy −5 s i +5 s
  const labels = await page
    .locator(".editor-transport-main button")
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label")));
  expect(labels).toEqual([
    "Cofnij o 5 sekund",
    "Odtwórz",
    "Przewiń o 5 sekund",
  ]);
  // ukryta oś: ta sama nakładka na materiale
  await page.keyboard.press("t");
  await expect(seek).toHaveCount(1);
  await expect(
    page.locator('.editor-monitor .editor-transport[data-overlay="true"]'),
  ).toHaveCount(1);
  await page.keyboard.press("t");
  await expect(page.locator(".editor-dock .editor-transport")).toHaveCount(1);
  // widok: zaznaczony aktualny preset, skróty w menu „⋯”
  await page
    .getByRole("button", { name: "Widok", exact: false })
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Montaż", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Skróty klawiszowe" }).click();
  await expect(
    page.getByRole("dialog", { name: "Skróty klawiszowe" }),
  ).toBeVisible();
});

test("button layout: view group in the toolbar; expand hides the material row; Esc restores", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  const toolbar = page.locator(".editor-toolbar");
  for (const name of [
    "Widok",
    "Rozszerz edytor",
    "Skróty klawiszowe",
    "Zapisz wszystkie korekty",
  ]) {
    await expect(toolbar.getByRole("button", { name })).toBeVisible();
  }
  await expect(
    page.locator(".editor-top").getByRole("button", { name: "Widok" }),
  ).toHaveCount(0);
  await toolbar.getByRole("button", { name: "Rozszerz edytor" }).click();
  await expect(page.locator(".editor-top")).toBeHidden();
  await expect(toolbar).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".editor-top")).toBeVisible();
  // menu „⋯”: szczegóły mieszczą się w oknie
  await page
    .locator(".editor-top")
    .getByRole("button", { name: "Więcej opcji materiału" })
    .click();
  await page.getByText("Szczegóły materiału i retencja").click();
  const panel = page.locator(".editor-popover-panel");
  const box = (await panel.boundingBox())!;
  expect(box.width).toBeGreaterThan(400);
  expect(await panel.evaluate((n) => n.scrollWidth <= n.clientWidth + 1)).toBe(
    true,
  );
});
