import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { existsSync, mkdirSync, writeFileSync } from "fs";
import { join } from "path";

const ALLOWED_IMAGE_EXT = /\.(png|jpe?g|webp|avif)$/i;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

/**
 * Upload múltiplo de fotos do produto para montagem de slideshow no invideo.
 */
export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const formData = await req.formData();
    const entries = [...formData.getAll("files"), ...formData.getAll("file")].filter(
      (entry): entry is File => entry instanceof File && entry.size > 0
    );

    if (entries.length === 0) {
      return NextResponse.json({ error: "Nenhuma imagem enviada." }, { status: 400 });
    }

    const uploadDir = join(process.cwd(), "public", "uploads", "images");
    if (!existsSync(uploadDir)) {
      mkdirSync(uploadDir, { recursive: true });
    }

    const imageUrls: string[] = [];

    for (let i = 0; i < entries.length; i++) {
      const file = entries[i];
      const mime = file.type || "";
      if (!mime.startsWith("image/") && !ALLOWED_IMAGE_EXT.test(file.name)) {
        return NextResponse.json(
          { error: `Formato inválido em "${file.name}". Envie JPG, PNG ou WebP.` },
          { status: 400 }
        );
      }

      if (file.size > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: `A imagem "${file.name}" ultrapassa o limite de 15 MB.` },
          { status: 400 }
        );
      }

      const cleanName = file.name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9.]+/g, "-")
        .replace(/^-+|-+$/g, "") || "foto.jpg";

      const uniqueName = `img-${Date.now()}-${i}-${cleanName}`;
      const filePath = join(uploadDir, uniqueName);
      const buffer = Buffer.from(await file.arrayBuffer());
      writeFileSync(filePath, buffer);
      imageUrls.push(`/uploads/images/${uniqueName}`);
    }

    return NextResponse.json({
      success: true,
      imageUrls,
    });
  } catch (err: any) {
    console.error("[image/upload] Erro:", err);
    return NextResponse.json(
      { error: err?.message || "Falha ao salvar imagens." },
      { status: 500 }
    );
  }
}
