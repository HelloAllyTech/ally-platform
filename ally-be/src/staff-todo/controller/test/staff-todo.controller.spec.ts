import { FEATURE_TOGGLE_KEY } from 'src/auth/decorators/feature-toggle.decorator';
import {
  FEATURE_TOGGLES,
  FeatureToggleKey,
} from 'src/authorization/constants/admin-feature-toggle.constants';

import { StaffTodoController } from '../staff-todo.controller';

describe('StaffTodoController', () => {
  const handlers = Object.getOwnPropertyNames(
    StaffTodoController.prototype,
  ).filter((name) => name !== 'constructor');

  it('has routes to check', () => {
    expect(handlers.length).toBeGreaterThan(0);
  });

  it.each(handlers)('%s needs the To-do toggle', (name) => {
    const fn = (
      StaffTodoController.prototype as unknown as Record<string, object>
    )[name];
    expect(Reflect.getMetadata(FEATURE_TOGGLE_KEY, fn)?.featureKey).toBe(
      FeatureToggleKey.STAFF_TODO,
    );
  });

  it('ships off: not on by default and limited to platform-wide admins', () => {
    const definition = FEATURE_TOGGLES.find(
      (t) => t.key === FeatureToggleKey.STAFF_TODO,
    );
    expect(definition).toBeDefined();
    expect(definition?.defaultEnabled).toBeUndefined();
    expect(definition?.platformOnly).toBe(true);
  });
});
