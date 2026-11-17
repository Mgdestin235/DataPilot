declare module "ml-random-forest" {
  export class RandomForestClassifier {
    constructor(options?: Record<string, unknown>);
    train(x: number[][], y: number[]): void;
    predict(x: number[][]): number[];
  }
  export class RandomForestRegression {
    constructor(options?: Record<string, unknown>);
    train(x: number[][], y: number[]): void;
    predict(x: number[][]): number[];
  }
}
