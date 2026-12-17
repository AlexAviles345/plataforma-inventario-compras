import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthDomainError } from './errors';
import { mapException } from './http-exception.filter';

describe('mapException', () => {
  it('keeps domain errors as declared', () => {
    expect(
      mapException(
        new AuthDomainError(409, 'VERSION_CONFLICT', 'Conflicto', [], {
          'Retry-After': '2',
        }),
      ),
    ).toEqual({
      statusCode: 409,
      code: 'VERSION_CONFLICT',
      message: 'Conflicto',
      details: [],
      headers: { 'Retry-After': '2' },
    });
  });

  it('maps framework exceptions to stable codes without their messages', () => {
    expect(mapException(new NotFoundException('Cannot GET /x'))).toEqual({
      statusCode: 404,
      code: 'RESOURCE_NOT_FOUND',
      message: 'El recurso solicitado no existe',
    });
    expect(mapException(new UnauthorizedException()).code).toBe(
      'AUTHENTICATION_REQUIRED',
    );
    expect(mapException(new BadRequestException('interno')).message).toBe(
      'La solicitud contiene datos inválidos',
    );
    expect(mapException(new ConflictException()).code).toBe('CONFLICT');
  });

  it('maps body parser failures', () => {
    expect(
      mapException({ type: 'entity.parse.failed', status: 400 }).message,
    ).toBe('El cuerpo JSON de la solicitud es inválido');
    expect(mapException({ type: 'entity.too.large', status: 413 }).code).toBe(
      'PAYLOAD_TOO_LARGE',
    );
  });

  it('hides unexpected errors behind INTERNAL_ERROR', () => {
    const mapped = mapException(new Error('password_hash column missing'));
    expect(mapped).toMatchObject({ statusCode: 500, code: 'INTERNAL_ERROR' });
    expect(mapped.message).not.toContain('password_hash');
  });
});
