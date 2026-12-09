export class AppError extends Error {
  readonly code: string;
  readonly isOperational: boolean;

  constructor(
    message: string,
    code = 'APP_ERROR',
    isOperational = true,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
    this.isOperational = isOperational;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Acesso não autorizado.', options?: ErrorOptions) {
    super(message, 'UNAUTHORIZED', true, options);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Dados de entrada inválidos.', options?: ErrorOptions) {
    super(message, 'VALIDATION_ERROR', true, options);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Recurso não encontrado.', options?: ErrorOptions) {
    super(message, 'NOT_FOUND', true, options);
  }
}

export class InfrastructureError extends AppError {
  constructor(
    message = 'Erro interno de infraestrutura.',
    isOperational = false,
    options?: ErrorOptions,
  ) {
    super(message, 'INFRASTRUCTURE_ERROR', isOperational, options);
  }
}
