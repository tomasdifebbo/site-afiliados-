import { describe, it, expect } from "vitest";
import {
  createRenderJob,
  getRenderJob,
  updateRenderJobFromLogLine,
  completeRenderJob,
  failRenderJob,
  cancelRenderJob,
  parseProgressMarker,
} from "../videoRenderJobs";

describe("videoRenderJobs", () => {
  it("parses structured [PROGRESS] markers accurately", () => {
    expect(parseProgressMarker("[PROGRESS] 42 | Renderizando Produto #4/10")).toEqual({
      percent: 42,
      stage: "Renderizando Produto #4/10",
    });
    expect(parseProgressMarker(" > [PROGRESS] 105 | Finalizando")).toEqual({
      percent: 100,
      stage: "Finalizando",
    });
    expect(parseProgressMarker("random log line")).toBeNull();
  });

  it("tracks full job lifecycle immutably through progress, completion, error and cancel", () => {
    const job = createRenderJob({ categoria: "Natal", productCount: 15 });
    expect(job.status).toBe("running");
    expect(job.percent).toBe(2);

    updateRenderJobFromLogLine(job.jobId, "[PROGRESS] 55 | Narração 8/15");
    const mid = getRenderJob(job.jobId);
    expect(mid?.percent).toBe(55);
    expect(mid?.stage).toBe("Narração 8/15");

    completeRenderJob(job.jobId, {
      success: true,
      videoUrl: "/videos/natal.mp4",
      filename: "natal.mp4",
      productCount: 15,
      categoria: "Natal",
    });
    const done = getRenderJob(job.jobId);
    expect(done?.status).toBe("done");
    expect(done?.percent).toBe(100);
    expect(done?.result?.videoUrl).toBe("/videos/natal.mp4");

    const j2 = createRenderJob({ categoria: "Casa", productCount: 8 });
    failRenderJob(j2.jobId, "FFmpeg error");
    expect(getRenderJob(j2.jobId)?.status).toBe("error");
    expect(getRenderJob(j2.jobId)?.error).toBe("FFmpeg error");

    let killed = false;
    const j3 = createRenderJob({
      categoria: "Tech",
      productCount: 10,
      onCancel: () => {
        killed = true;
      },
    });
    expect(cancelRenderJob(j3.jobId)).toBe(true);
    expect(killed).toBe(true);
    expect(getRenderJob(j3.jobId)?.status).toBe("cancelled");
  });
});
