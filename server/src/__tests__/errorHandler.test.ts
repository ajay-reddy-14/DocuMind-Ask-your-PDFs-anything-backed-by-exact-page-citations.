import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { AppError, errorHandler } from '../middleware/errorHandler';

function createMockResponse() {
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
  return res as unknown as Response & { status: jest.Mock; json: jest.Mock };
}

describe('errorHandler middleware', () => {
  const req = {} as Request;
  const next = jest.fn() as NextFunction;

  it('handles AppError with its statusCode and message', () => {
    const res = createMockResponse();
    errorHandler(new AppError('Document not found.', 404), req, res, next);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: 'Document not found.',
    });
  });

  it('maps Multer LIMIT_FILE_SIZE to 413', () => {
    const res = createMockResponse();
    errorHandler(new multer.MulterError('LIMIT_FILE_SIZE'), req, res, next);

    expect(res.status).toHaveBeenCalledWith(413);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: 'File is too large. Please upload a smaller PDF.',
    });
  });

  it('maps Prisma P2002 and P2025 error codes', () => {
    const resConflict = createMockResponse();
    const errP2002 = Object.assign(new Error('Unique constraint'), { code: 'P2002' });
    errorHandler(errP2002, req, resConflict, next);
    expect(resConflict.status).toHaveBeenCalledWith(409);

    const resNotFound = createMockResponse();
    const errP2025 = Object.assign(new Error('Not found'), { code: 'P2025' });
    errorHandler(errP2025, req, resNotFound, next);
    expect(resNotFound.status).toHaveBeenCalledWith(404);
  });

  it('returns 500 without leaking details for unexpected errors', () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = createMockResponse();

    errorHandler(new Error('Sensitive DB failure'), req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: 'An unexpected server error occurred.',
    });
    consoleSpy.mockRestore();
  });
});
