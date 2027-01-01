import { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { prisma } from '../config/database';
import { asyncHandler } from '../utils/asyncHandler';
import { successResponse } from '../utils/response';
import { AppError } from '../middleware/errorHandler';
import { documentProcessingService } from '../services/documents/documentProcessing.service';

/**
 * The multipart MIME type is supplied by the client and can be spoofed.
 * Check the first eight bytes of the stored file before creating a document
 * or scheduling PDF extraction. This is not full PDF validation.
 */
async function validateUploadedPdf(filePath: string): Promise<void> {
  try {
    const file = await fs.promises.open(filePath, 'r');
    try {
      const header = Buffer.alloc(8);
      const { bytesRead } = await file.read(header, 0, header.length, 0);
      // Use latin1 rather than ASCII so high bits cannot be stripped from
      // arbitrary binary bytes during the signature comparison.
      if (bytesRead !== header.length || !/^%PDF-[0-9]\.[0-9]$/.test(header.toString('latin1'))) {
        throw new AppError('Invalid PDF file. Please upload a file with a valid PDF header.', 400);
      }
    } finally {
      await file.close();
    }
  } catch (err) {
    // Multer has already written the file. Remove rejected uploads without
    // masking the original validation or I/O error if cleanup itself fails.
    try {
      await fs.promises.rm(filePath, { force: true });
    } catch (cleanupError) {
      console.error('Could not remove rejected PDF upload:', cleanupError);
    }
    throw err;
  }
}

// POST /api/documents/upload
export const uploadDocument = asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) {
    throw new AppError('No file uploaded. Please attach a PDF file.', 400);
  }

  const userId = req.userId!;
  const { originalname, size, path: filePath } = req.file;
  await validateUploadedPdf(filePath);

  // Create the document record (status: PENDING initially)
  const document = await prisma.document.create({
    data: {
      userId,
      title: path.basename(originalname, '.pdf'),
      originalFileName: originalname,
      fileSize: size,
      storagePath: filePath,
      status: 'PENDING',
    },
  });

  // Start async processing – don't await here so the upload returns immediately
  documentProcessingService.processDocument(document.id).catch((err: unknown) => {
    console.error(`Failed to process document ${document.id}:`, err);
  });

  successResponse(res, document, 201);
});

// GET /api/documents
export const listDocuments = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.userId!;

  const documents = await prisma.document.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      title: true,
      originalFileName: true,
      fileSize: true,
      pageCount: true,
      status: true,
      createdAt: true,
    },
  });

  successResponse(res, documents);
});

// GET /api/documents/:id
export const getDocument = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.userId!;
  const { id } = req.params as { id: string };

  const document = await prisma.document.findFirst({
    where: { id, userId },
    include: {
      _count: { select: { chunks: true, conversations: true } },
    },
  });

  if (!document) {
    throw new AppError('Document not found.', 404);
  }

  successResponse(res, document);
});

// DELETE /api/documents/:id
export const deleteDocument = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.userId!;
  const { id } = req.params as { id: string };

  const document = await prisma.document.findFirst({ where: { id, userId } });
  if (!document) {
    throw new AppError('Document not found.', 404);
  }

  // Remove from database (cascades to chunks, conversations, messages)
  await prisma.document.delete({ where: { id } });

  // Remove the file from disk
  if (fs.existsSync(document.storagePath)) {
    fs.unlinkSync(document.storagePath);
  }

  successResponse(res, { message: 'Document deleted successfully.' });
});

// POST /api/documents/:id/summary
export const summarizeDocument = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.userId!;
  const { id } = req.params as { id: string };

  const document = await prisma.document.findFirst({ where: { id, userId } });
  if (!document) {
    throw new AppError('Document not found.', 404);
  }

  if (document.status !== 'PROCESSED') {
    throw new AppError(
      'Document is not fully processed yet. Please wait until processing is complete.',
      422
    );
  }

  // Lazy import to avoid loading AI libraries until needed
  const { summaryService } = await import('../services/ai/summary.service');
  const summary = await summaryService.generateSummary(id);

  successResponse(res, summary);
});

