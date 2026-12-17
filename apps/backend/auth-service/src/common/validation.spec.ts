import { plainToInstance, Type } from 'class-transformer';
import {
  IsArray,
  IsEmail,
  IsIn,
  ValidateNested,
  validateSync,
} from 'class-validator';
import { flattenValidationErrors } from './validation';

class AssignmentDto {
  @IsIn(['INVENTORY', 'PURCHASES'])
  system!: string;
}

class UserDto {
  @IsEmail()
  email!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AssignmentDto)
  assignments!: AssignmentDto[];
}

describe('flattenValidationErrors', () => {
  it('uses client JSON paths, including array indexes', () => {
    const dto = plainToInstance(UserDto, {
      email: 'no-es-email',
      assignments: [{ system: 'INVENTORY' }, { system: 'OTRO' }],
    });
    const details = flattenValidationErrors(validateSync(dto));
    expect(details).toMatchObject([
      { field: 'email', code: 'IS_EMAIL' },
      { field: 'assignments[1].system', code: 'IS_IN' },
    ]);
    expect(details.every((detail) => detail.message.length > 0)).toBe(true);
  });

  it('never exposes the rejected value', () => {
    const dto = plainToInstance(UserDto, {
      email: 'secreto-no-valido',
      assignments: [],
    });
    const serialized = JSON.stringify(
      flattenValidationErrors(validateSync(dto)),
    );
    expect(serialized).not.toContain('secreto-no-valido');
  });
});
