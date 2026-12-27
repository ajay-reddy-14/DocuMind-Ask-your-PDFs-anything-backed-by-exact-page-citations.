import fs from 'fs';
import os from 'os';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

jest.mock('../config/database', () => ({
  prisma: { document: { create: jest.fn() } },
}));
jest.mock('../services/documents/documentProcessing.service', () => ({
  documentProcessingService: { processDocument: jest.fn() },
}));

import { uploadDocument } from '../controllers/document.controller';
import { prisma } from '../config/database';
import { documentProcessingService } from '../services/documents/documentProcessing.service';

const createDocument = prisma.document.create as jest.Mock;
const processDocument = documentProcessingService.processDocument as jest.Mock;

// Authenticate/Multer are already handled before this controller. Use real
// temporary files and mock only DB persistence and background indexing.
function invokeUpload(filePath?: string) {
  const req = {
    userId: 'user-1',
    ...(filePath ? {
      file: {
        path: filePath, originalname: 'sample.pdf', filename: 'sample.pdf',
        mimetype: 'application/pdf', size: fs.statSync(filePath).size,
      },
    } : {}),
  } as unknown as Request;
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const done = new Promise<unknown>(resolve => {
    res.json.mockImplementation(() => resolve(undefined));
    uploadDocument(req, res as unknown as Response, resolve as NextFunction);
  });
  return { res, done };
}

describe('PDF upload header validation', () => {
  let dir: string;
  let filePath: string;

  beforeEach(async () => {
    jest.resetAllMocks();
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'documind-upload-test-'));
    filePath = path.join(dir, 'sample.pdf');
    createDocument.mockResolvedValue({ id: 'doc-1' });
    processDocument.mockResolvedValue(undefined);
  });

  afterEach(async () => {
    await fs.promises.rm(dir, { recursive: true, force: true });
  });

  it.each([
    '%PDF-1.7\nsynthetic fixture',
    '%PDF-2.0\nsynthetic fixture',
  ])('accepts a recognized header and schedules processing: %s', async (content) => {
    await fs.promises.writeFile(filePath, content);
    const { done, res } = invokeUpload(filePath);
    await expect(done).resolves.toBeUndefined();
    expect(createDocument).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ storagePath: filePath, status: 'PENDING', userId: 'user-1' }),
    }));
    expect(processDocument).toHaveBeenCalledWith('doc-1');
    expect(res.status).toHaveBeenCalledWith(201);
    expect(fs.existsSync(filePath)).toBe(true);
  });

  it.each([
    ['spoofed MIME', Buffer.from('This is plain text, not a PDF.')],
    ['empty file', Buffer.alloc(0)],
    ['truncated header', Buffer.from('%PDF-1.')],
    ['invalid version syntax', Buffer.from('%PDF-abc\n')],
    ['header later in file', Buffer.from('not-a-pdf %PDF-1.7')],
    ['high-bit spoof', Buffer.from([0xa5, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])],
  ])('rejects %s without persisting or indexing and removes the file', async (_, content) => {
    await fs.promises.writeFile(filePath, content);
    const { done, res } = invokeUpload(filePath);
    await expect(done).resolves.toMatchObject({ statusCode: 400, message: expect.stringContaining('Invalid PDF') });
    expect(createDocument).not.toHaveBeenCalled();
    expect(processDocument).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
    expect(fs.existsSync(filePath)).toBe(false);
  });

  it('retains the existing missing-file 400 response', async () => {
    const { done } = invokeUpload();
    await expect(done).resolves.toMatchObject({ statusCode: 400, message: expect.stringContaining('No file uploaded') });
    expect(createDocument).not.toHaveBeenCalled();
    expect(processDocument).not.toHaveBeenCalled();
  });
});
