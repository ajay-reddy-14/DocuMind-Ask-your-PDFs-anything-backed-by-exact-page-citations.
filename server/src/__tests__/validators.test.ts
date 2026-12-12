import { registerSchema, loginSchema } from '../validators/auth.validators';
import {
  idParamSchema,
  paginationSchema,
  createConversationSchema,
  createMessageSchema,
} from '../validators/conversation.validators';

describe('Auth validators', () => {
  it('validates and normalizes registration input', () => {
    const parsed = registerSchema.parse({
      name: '  Jane Doe  ',
      email: '  JANE@Example.COM ',
      password: 'strongpassword123',
    });

    expect(parsed).toEqual({
      name: 'Jane Doe',
      email: 'jane@example.com',
      password: 'strongpassword123',
    });
  });

  it('rejects short passwords and invalid emails', () => {
    const result = registerSchema.safeParse({
      name: 'Jane',
      email: 'not-an-email',
      password: 'short',
    });

    expect(result.success).toBe(false);
  });

  it('validates login input', () => {
    expect(
      loginSchema.safeParse({ email: 'user@example.com', password: 'secret' }).success
    ).toBe(true);
    expect(loginSchema.safeParse({ email: 'user@example.com', password: '' }).success).toBe(
      false
    );
  });
});

describe('Conversation validators', () => {
  const validUuid = '550e8400-e29b-41d4-a716-446655440000';

  it('validates UUID params', () => {
    expect(idParamSchema.safeParse({ id: validUuid }).success).toBe(true);
    expect(idParamSchema.safeParse({ id: 'invalid-uuid' }).success).toBe(false);
  });

  it('applies pagination defaults and bounds', () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(paginationSchema.safeParse({ page: 1, limit: 101 }).success).toBe(false);
  });

  it('validates createConversation and createMessage payloads', () => {
    expect(
      createConversationSchema.safeParse({ documentId: validUuid, title: '  My Chat  ' })
        .success
    ).toBe(true);
    expect(createMessageSchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(createMessageSchema.safeParse({ content: 'What is on page 2?' }).success).toBe(
      true
    );
  });
});
