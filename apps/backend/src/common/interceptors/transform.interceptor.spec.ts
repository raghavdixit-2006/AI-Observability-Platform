import { of } from 'rxjs';
import { TransformInterceptor } from './transform.interceptor';

describe('TransformInterceptor', () => {
  it('wraps handler data in the consistent success envelope', async () => {
    const interceptor = new TransformInterceptor<{ value: number }>();
    const result = await new Promise((resolve, reject) => {
      interceptor
        .intercept({} as never, { handle: () => of({ value: 42 }) })
        .subscribe({
          next: resolve,
          error: reject,
        });
    });

    expect(result).toEqual({ success: true, data: { value: 42 }, message: '' });
  });
});
