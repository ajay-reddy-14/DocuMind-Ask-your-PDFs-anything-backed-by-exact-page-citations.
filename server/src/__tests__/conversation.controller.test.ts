import type { NextFunction, Request, Response } from 'express';

jest.mock('../config/database', () => ({
  prisma: { conversation: { findFirst: jest.fn() }, $transaction: jest.fn() },
}));

jest.mock('../services/rag/rag.service', () => ({
  ragService: { answerQuestion: jest.fn() },
}));

import { sendMessage } from '../controllers/conversation.controller';
import { prisma } from '../config/database';
import { ragService } from '../services/rag/rag.service';

const findConversation = prisma.conversation.findFirst as jest.Mock;
const transaction = prisma.$transaction as jest.Mock;
const answerQuestion = ragService.answerQuestion as jest.Mock;
const tx = {
  message: { create: jest.fn() },
  conversation: { update: jest.fn() },
};
const sources = [{ documentTitle: 'Sample PDF', pageNumber: 2, chunkIndex: 0 }];
const assistant = { id: 'answer-1', role: 'ASSISTANT', content: 'An evidence-backed answer.', sources };

function invokeSend() {
  const req = {
    userId: 'user-1',
    params: { id: 'conv-1' },
    body: { content: 'What does the PDF say?' },
  } as unknown as Request;
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const done = new Promise<unknown>(resolve => {
    res.json.mockImplementation(() => resolve(undefined));
    sendMessage(req, res as unknown as Response, resolve as NextFunction);
  });
  return { res, done };
}

describe('Save complete conversation turns atomically', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    findConversation.mockResolvedValue({ document: { id: 'doc-1', status: 'PROCESSED' } });
    answerQuestion.mockResolvedValue({ answer: assistant.content, sources });
    tx.message.create.mockResolvedValueOnce({ id: 'question-1' }).mockResolvedValueOnce(assistant);
    tx.conversation.update.mockResolvedValue({});
    transaction.mockImplementation(async callback => callback(tx));
  });

  it('generates before opening the transaction and saves both messages and activity together', async () => {
    const { res, done } = invokeSend();
    await expect(done).resolves.toBeUndefined();

    expect(findConversation).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'conv-1', userId: 'user-1' },
    }));
    expect(answerQuestion).toHaveBeenCalledWith('doc-1', 'conv-1', 'What does the PDF say?');
    expect(answerQuestion.mock.invocationCallOrder[0]).toBeLessThan(transaction.mock.invocationCallOrder[0]);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(tx.message.create).toHaveBeenCalledTimes(2);
    expect(tx.message.create).toHaveBeenNthCalledWith(1, {
      data: { conversationId: 'conv-1', role: 'USER', content: 'What does the PDF say?', createdAt: expect.any(Date) },
    });
    expect(tx.message.create).toHaveBeenNthCalledWith(2, {
      data: { conversationId: 'conv-1', role: 'ASSISTANT', content: assistant.content, sources, createdAt: expect.any(Date) },
    });
    const questionTime = tx.message.create.mock.calls[0][0].data.createdAt.getTime();
    const answerTime = tx.message.create.mock.calls[1][0].data.createdAt.getTime();
    expect(answerTime).toBeGreaterThan(questionTime);
    expect(tx.conversation.update).toHaveBeenCalledWith({
      where: { id: 'conv-1' }, data: { updatedAt: expect.any(Date) },
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: assistant });
  });

  it('does not create messages or open a transaction when AI generation fails', async () => {
    const failure = new Error('AI provider unavailable');
    answerQuestion.mockRejectedValueOnce(failure);
    const { res, done } = invokeSend();
    await expect(done).resolves.toBe(failure);
    expect(transaction).not.toHaveBeenCalled();
    expect(tx.message.create).not.toHaveBeenCalled();
    expect(tx.conversation.update).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('forwards transaction failures without returning an incomplete turn', async () => {
    const failure = new Error('Could not store answer');
    tx.message.create.mockReset().mockResolvedValueOnce({ id: 'question-1' }).mockRejectedValueOnce(failure);
    const { res, done } = invokeSend();
    await expect(done).resolves.toBe(failure);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(tx.conversation.update).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('rejects inaccessible conversations without generating or persisting', async () => {
    findConversation.mockResolvedValueOnce(null);
    const { done } = invokeSend();
    await expect(done).resolves.toMatchObject({ statusCode: 404 });
    expect(answerQuestion).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects unprocessed documents without generating or persisting', async () => {
    findConversation.mockResolvedValueOnce({ document: { id: 'doc-1', status: 'PROCESSING' } });
    const { done } = invokeSend();
    await expect(done).resolves.toMatchObject({ statusCode: 422 });
    expect(answerQuestion).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });
});
