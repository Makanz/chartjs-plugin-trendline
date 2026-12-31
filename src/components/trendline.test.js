import {
    addFitter,
    collectDataPoints,
    calculateProjectedCoordinates,
    sampleExponentialPath,
    clipPolylineToArea,
    EXPONENTIAL_CURVE_SEGMENTS,
} from './trendline.js';
import 'jest-canvas-mock';

import { LineFitter } from '../utils/lineFitter.js';
import { ExponentialFitter } from '../utils/exponentialFitter.js';
import * as drawingUtils from '../utils/drawing.js';
import * as labelUtils from './label.js';

jest.mock('../utils/lineFitter'); 
jest.mock('../utils/exponentialFitter');
jest.mock('../utils/drawing', () => ({
  drawTrendline: jest.fn(),
  drawTrendlinePath: jest.fn(),
  fillBelowTrendline: jest.fn(),
  fillBelowTrendlinePath: jest.fn(),
  setLineStyle: jest.fn(),
}));
jest.mock('./label', () => ({ addTrendlineLabel: jest.fn() }));

describe('addFitter', () => {
    let mockCtx;
    let mockDatasetMeta;
    let mockDataset;
    let mockXScale;
    let mockYScale;
    let mockLineFitterInstance;

    beforeEach(() => {
        jest.clearAllMocks();
        mockLineFitterInstance = {
            add: jest.fn(),
            f: jest.fn(x => x * 2 + 1), 
            slope: jest.fn(() => 2),    
            intercept: jest.fn(() => 1),
            fo: jest.fn(() => 50), 
            scale: jest.fn(() => 1), 
            minx: undefined, 
            maxx: undefined, 
            count: 0,        
            sumx: 0, sumy: 0, sumx2: 0, sumxy: 0,
        };
        LineFitter.mockImplementation(() => mockLineFitterInstance);
        
        mockCtx = {
            save: jest.fn(), translate: jest.fn(), rotate: jest.fn(), fillText: jest.fn(),
            measureText: jest.fn(() => ({ width: 50 })), font: '', fillStyle: '',
            strokeStyle: '', lineWidth: 0, beginPath: jest.fn(), moveTo: jest.fn(),
            lineTo: jest.fn(), stroke: jest.fn(), restore: jest.fn(),
        };
        
        mockDatasetMeta = {
            controller: {
                chart: {
                    scales: { 'y': { getPixelForValue: jest.fn(val => val * 10), getValueForPixel: jest.fn(pixel => pixel / 10) } },
                    options: { parsing: { xAxisKey: 'x', yAxisKey: 'y' } },
                    chartArea: { top: 50, bottom: 450, left: 50, right: 750, width: 700, height: 400 },
                    data: { labels: [] }
                }
            },
            data: [{x:0, y:0}] 
        };
        mockXScale = {
            getPixelForValue: jest.fn(val => val * 10), 
            getValueForPixel: jest.fn(pixel => pixel / 10), 
            options: { type: 'linear' }
        };
        mockYScale = { getPixelForValue: jest.fn(val => val * 10), getValueForPixel: jest.fn(pixel => pixel / 10) };
        
        mockDataset = {
            data: [ { x: 10, y: 30 }, { x: 20, y: 50 }, { x: 30, y: 70 } ], 
            yAxisID: 'y', 
            borderColor: 'blue', borderWidth: 2,
            trendlineLinear: {
                colorMin: 'red', colorMax: 'red', width: 3, lineStyle: 'dashed',
                fillColor: false, trendoffset: 0, projection: false,
                xAxisKey: 'x', yAxisKey: 'y',
                label: { display: true, text: 'My Trend', color: 'black', offset: 5, displayValue: true, percentage: false, font: { family: 'Arial', size: 12 } }
            }
        };
    });

    test('Scenario 1: Simple linear data, no projection, no offset', () => {
        mockDatasetMeta.data = [{x:10, y:30}]; 
        mockLineFitterInstance.minx = 10; 
        mockLineFitterInstance.maxx = 30; 
        mockLineFitterInstance.count = 3;
        mockLineFitterInstance.f = jest.fn(x => {
            if (x === 10) return 21; 
            if (x === 30) return 61; 
            return 2*x+1; 
        });
        mockXScale.getPixelForValue = jest.fn(val => {
            if (val === 10) return 100; 
            if (val === 30) return 300; 
            return val*10;
        });
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => {
            if (val === 21) return 210; 
            if (val === 61) return 610; 
            return val*10;
        });
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(3);
        // Expecting clipped coordinates based on previous log analysis {"x1":100,"y1":210,"x2":220,"y2":450}
        expect(drawingUtils.drawTrendline).toHaveBeenCalledWith(expect.objectContaining({ x1: 100, y1: 210, x2: 220, y2: 450 }));
        expect(labelUtils.addTrendlineLabel).toHaveBeenCalledTimes(1);
    });

    test('Scenario 2: Data with null or undefined values', () => {
        mockDataset.data = [ { x: 10, y: 30 }, null, { x: 20, y: 50 }, undefined, { x: 30, y: 70 } ];
        mockDatasetMeta.data = [{x:10, y:30}]; 
        mockLineFitterInstance.minx = 10; 
        mockLineFitterInstance.maxx = 30;
        mockLineFitterInstance.count = 3; 
        mockLineFitterInstance.f = jest.fn(x => (x === 10 ? 21 : (x === 30 ? 61 : 2 * x + 1)));
        mockXScale.getPixelForValue = jest.fn(val => (val === 10 ? 100 : (val === 30 ? 300 : val*10) ));
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => (val === 21 ? 210 : (val === 61 ? 610 : val*10)));
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(3);
        // Expecting clipped coordinates as per Scenario 1, since data and chartArea are similar enough
        // for the same clipping to occur on the unclipped (100,210)-(300,610) line.
        expect(drawingUtils.drawTrendline).toHaveBeenCalledWith(expect.objectContaining({ x1: 100, y1: 210, x2: 220, y2: 450 }));
        expect(labelUtils.addTrendlineLabel).toHaveBeenCalledTimes(1);
    });

    test('Scenario 3: trendlineLinear.projection is true', () => {
        mockDataset.trendlineLinear.projection = true;
        mockDatasetMeta.data = [{x:10, y:30}]; 
        mockLineFitterInstance.count = 3; 
        mockLineFitterInstance.slope = jest.fn(() => 2); 
        mockLineFitterInstance.intercept = jest.fn(() => 1); 
        mockLineFitterInstance.f = jest.fn(x => mockLineFitterInstance.slope() * x + mockLineFitterInstance.intercept());
        
        // Expected data values for intersections based on y=2x+1 and chartArea {t:50,b:450,l:50,r:750}, scales val = px/10
        // For the filter in trendline.js: actualChartMinY = 5, actualChartMaxY = 45.
        // Valid intersection points (data values): (5,11) and (22,45)
        mockXScale.getPixelForValue = jest.fn(val => {
            if (val === 5) return 50;   
            if (val === 22) return 220; 
            return NaN; 
        });
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => {
            if (val === 11) return 110; 
            if (val === 45) return 450; 
            return NaN; 
        });
        mockXScale.getValueForPixel = jest.fn(pixel => {
            if (pixel === mockDatasetMeta.controller.chart.chartArea.left) return 5; 
            if (pixel === mockDatasetMeta.controller.chart.chartArea.right) return 75; 
            return NaN;
        });
        // This mock ensures that chartMinY/MaxY are correctly ordered for the filter
        // based on the corrected logic in trendline.js (Math.min/max of top/bottom data values)
        mockDatasetMeta.controller.chart.scales.y.getValueForPixel = jest.fn(pixel => {
            if (pixel === mockDatasetMeta.controller.chart.chartArea.top) return 5; 
            if (pixel === mockDatasetMeta.controller.chart.chartArea.bottom) return 45; 
            return NaN;
        });

        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(drawingUtils.drawTrendline).toHaveBeenCalledWith(expect.objectContaining({ x1: 50, y1: 110, x2: 220, y2: 450 }));
    });
    
    test('Scenario 3b: trendlineLinear.projection is true (negative slope)', () => {
        mockDataset.trendlineLinear.projection = true;
        mockDatasetMeta.data = [{x:10, y:30}]; 
        mockLineFitterInstance.count = 3; 
        mockLineFitterInstance.slope = jest.fn(() => -2); 
        mockLineFitterInstance.intercept = jest.fn(() => 100); 
        mockLineFitterInstance.f = jest.fn(x => mockLineFitterInstance.slope() * x + mockLineFitterInstance.intercept());
        
        // Expected data values for intersections based on y=-2x+100
        // For the filter in trendline.js: actualChartMinY = 5, actualChartMaxY = 45.
        // Valid intersection points (data values): (27.5,45) and (47.5,5)
        mockXScale.getPixelForValue = jest.fn(val => {
            if (val === 27.5) return 275;
            if (val === 47.5) return 475;
            return NaN;
        });
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => {
            if (val === 45) return 450;
            if (val === 5) return 50;
            return NaN;
        });
        mockXScale.getValueForPixel = jest.fn(pixel => (pixel === 50 ? 5 : (pixel === 750 ? 75 : NaN)));
        mockDatasetMeta.controller.chart.scales.y.getValueForPixel = jest.fn(pixel => (pixel === 50 ? 5 : (pixel === 450 ? 45 : NaN)));
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(drawingUtils.drawTrendline).toHaveBeenCalledWith(expect.objectContaining({ x1: 275, y1: 450, x2: 475, y2: 50 }));
    });

    test('Scenario 4: trendoffset (positive)', () => {
        mockDataset.trendlineLinear.trendoffset = 1; 
        mockDataset.data = [{ x: 5, y: 10 }, { x: 10, y: 30 }, { x: 20, y: 50 }]; 
        mockDatasetMeta.data = [{x:5, y:10}]; 
        mockLineFitterInstance.minx = 10; 
        mockLineFitterInstance.maxx = 20;
        mockLineFitterInstance.count = 2; 
        mockLineFitterInstance.f = jest.fn(x => (x === 10 ? 21 : (x === 20 ? 41 : NaN)));
        mockXScale.getPixelForValue = jest.fn(val => (val === 10 ? 100 : (val === 20 ? 200 : NaN)));
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => (val === 21 ? 210 : (val === 41 ? 410 : NaN)));
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(2);
        expect(drawingUtils.drawTrendline).toHaveBeenCalledWith(expect.objectContaining({ x1: 100, y1: 210, x2: 200, y2: 410 }));
    });

    test('Scenario 5: trendoffset (negative)', () => {
        mockDataset.trendlineLinear.trendoffset = -1; 
        mockDataset.data = [{ x: 10, y: 30 }, { x: 20, y: 50 }, { x: 30, y: 70 }]; 
        mockDatasetMeta.data = [{x:10, y:30}]; 
        mockLineFitterInstance.minx = 10; 
        mockLineFitterInstance.maxx = 20;
        mockLineFitterInstance.count = 2; 
        mockLineFitterInstance.f = jest.fn(x => (x === 10 ? 21 : (x === 20 ? 41 : NaN)));
        mockXScale.getPixelForValue = jest.fn(val => (val === 10 ? 100 : (val === 20 ? 200 : NaN)));
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => (val === 21 ? 210 : (val === 41 ? 410 : NaN)));
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(2);
        expect(drawingUtils.drawTrendline).toHaveBeenCalledWith(expect.objectContaining({ x1: 100, y1: 210, x2: 200, y2: 410 }));
    });
    
    test('Scenario 5b: trendoffset (negative) to exclude all but one point', () => {
        mockDataset.trendlineLinear.trendoffset = -2; 
        mockDataset.data = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }]; 
        mockDatasetMeta.data = [{x:0, y:0}];
        mockLineFitterInstance.minx = 0;
        mockLineFitterInstance.maxx = 0;
        mockLineFitterInstance.count = 1; 

        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(1);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(0,0);
        expect(drawingUtils.drawTrendline).not.toHaveBeenCalled(); 
        expect(labelUtils.addTrendlineLabel).not.toHaveBeenCalled(); 
    });

    test('Scenario 5c: trendoffset (negative) where it makes firstIndex search start beyond array bounds', () => {
        mockDataset.trendlineLinear.trendoffset = -3; 
        mockDataset.data = [{ x: 10, y: 30 }, { x: 20, y: 50 }, { x: 30, y: 70 }]; 
        mockDatasetMeta.data = [{x:10, y:30}];
        mockLineFitterInstance.count = 3; 
        mockLineFitterInstance.minx = 10; 
        mockLineFitterInstance.maxx = 30; 
        mockLineFitterInstance.f = jest.fn(x => (x === 10 ? 21 : (x === 30 ? 61 : NaN))); 
        mockXScale.getPixelForValue = jest.fn(val => (val === 10 ? 100 : (val === 30 ? 300 : NaN)));
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => (val === 21 ? 210 : (val === 61 ? 610 : NaN)));
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale); 
        
        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(3); 
        // Expect clipped coordinates based on Scenario 1's log output
        expect(drawingUtils.drawTrendline).toHaveBeenCalledWith(expect.objectContaining({ x1: 100, y1: 210, x2: 220, y2: 450 }));
    });

    test('Scenario 6: fillColor is true', () => {
        mockDataset.trendlineLinear.fillColor = 'rgba(0,0,255,0.1)';
        mockDatasetMeta.data = [{x:10, y:30}];
        mockLineFitterInstance.minx = 10; 
        mockLineFitterInstance.maxx = 30;
        mockLineFitterInstance.count = 3; 
        mockLineFitterInstance.f = jest.fn(x => (x === 10 ? 21 : (x === 30 ? 61 : NaN)));
        mockXScale.getPixelForValue = jest.fn(val => (val === 10 ? 100 : (val === 30 ? 300 : NaN)));
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => (val === 21 ? 210 : (val === 61 ? 610 : NaN)));
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(drawingUtils.fillBelowTrendline).toHaveBeenCalledTimes(1);
        // Expect clipped coordinates based on Scenario 1's log output
        expect(drawingUtils.fillBelowTrendline).toHaveBeenCalledWith(
            mockCtx, 100, 210, 220, 450, 
            mockDatasetMeta.controller.chart.chartArea.bottom,
            mockDataset.trendlineLinear.fillColor
        );
    });

    test('Handles time scale data correctly', () => {
        mockXScale.options.type = 'timeseries';
        const date1 = new Date('2023-01-01T00:00:00.000Z');
        const date2 = new Date('2023-01-02T00:00:00.000Z');
        const date1Str = date1.toISOString();
        const date2Str = date2.toISOString();
        mockDataset.data = [ { x: date1Str, y: 10 }, { t: date2Str, y: 20 } ]; 
        mockDataset.trendlineLinear.xAxisKey = 'x'; 
        mockDatasetMeta.data = [{ x: date1Str, y: 10 }]; 
        
        const date1Ts = date1.getTime();
        const date2Ts = date2.getTime();
        mockLineFitterInstance.minx = date1Ts;
        mockLineFitterInstance.maxx = date2Ts;
        mockLineFitterInstance.count = 2; 
        mockLineFitterInstance.f = jest.fn(t => {
            if (t === date1Ts) return 1.0; 
            if (t === date2Ts) return 2.0; 
            return NaN;
        }); 
        mockXScale.getPixelForValue = jest.fn(t => {
            if (t === date1Ts) return 50; 
            if (t === date2Ts) return 150; 
            return NaN;
        });
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => {
            if (val === 1.0) return 10; 
            if (val === 2.0) return 20; 
            return NaN;
        });

        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(2); 
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(date1.getTime(), 10);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(date2.getTime(), 20); 
        // The line (50,10) to (150,20) is outside chartArea.top=50, so it should be clipped out.
        expect(drawingUtils.drawTrendline).not.toHaveBeenCalled(); 
    });
    
    test('Handles data where x or y might be missing for object-type data but not timeseries', () => {
        mockXScale.options.type = 'linear'; 
        mockDataset.data = [ { x: 10, y: 30 }, { x: 20 }, { y: 70 }, { value: 90 } ];
        mockDatasetMeta.data = mockDataset.data; 
        mockLineFitterInstance.count = 1; 
        mockLineFitterInstance.minx = 10; 
        mockLineFitterInstance.maxx = 10; 
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(1);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(10, 30);
        expect(drawingUtils.setLineStyle).not.toHaveBeenCalled(); 
        expect(drawingUtils.drawTrendline).not.toHaveBeenCalled();
        expect(labelUtils.addTrendlineLabel).not.toHaveBeenCalled();
    });

    test('Uses parsingOptions for xAxisKey and yAxisKey if specific ones are not provided', () => {
        delete mockDataset.trendlineLinear.xAxisKey;
        delete mockDataset.trendlineLinear.yAxisKey;
        mockDatasetMeta.controller.chart.options.parsing = { xAxisKey: 'customX', yAxisKey: 'customY' };
        mockDataset.data = [{ customX: 5, customY: 15 }]; 
        mockDatasetMeta.data = [{customX: 5}]; 
        mockLineFitterInstance.count = 1; 
        mockLineFitterInstance.minx = 5;
        mockLineFitterInstance.maxx = 5;

        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(1); 
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(5, 15);
        expect(drawingUtils.setLineStyle).not.toHaveBeenCalled(); 
        expect(drawingUtils.drawTrendline).not.toHaveBeenCalled();
        expect(labelUtils.addTrendlineLabel).not.toHaveBeenCalled();
    });

    test('Configuration without label property (issue #118)', () => {
        // Test case for user's exact configuration that was failing
        mockDataset.trendlineLinear = {
            lineStyle: 'dotted',
            width: 2
        };
        mockDataset.data = [10, 20, 30, 40, 50];
        mockDatasetMeta.data = [10, 20, 30, 40, 50];
        mockLineFitterInstance.minx = 0;
        mockLineFitterInstance.maxx = 4;
        mockLineFitterInstance.count = 5;
        mockLineFitterInstance.f = jest.fn(x => {
            if (x === 0) return 100;
            if (x === 4) return 200;
            return x * 25 + 100;
        });
        mockXScale.getPixelForValue = jest.fn(val => {
            if (val === 0) return 100;
            if (val === 4) return 400;
            return val * 100 + 100;
        });
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => {
            if (val === 100) return 200;
            if (val === 200) return 300;
            return val * 1 + 100;
        });

        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);

        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(5);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(0, 10);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(1, 20);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(2, 30);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(3, 40);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(4, 50);
        expect(drawingUtils.setLineStyle).toHaveBeenCalledWith(mockCtx, 'dotted');
        expect(drawingUtils.drawTrendline).toHaveBeenCalled();
        expect(labelUtils.addTrendlineLabel).not.toHaveBeenCalled(); // No label should be added
    });

    test('Configuration without label property but with other properties', () => {
        // Test minimal configuration similar to issue #118
        mockDataset.trendlineLinear = {
            colorMin: 'red',
            width: 3,
            lineStyle: 'dashed'
        };
        mockDataset.data = [{ x: 10, y: 30 }, { x: 20, y: 50 }];
        mockDatasetMeta.data = [{ x: 10, y: 30 }];
        mockLineFitterInstance.minx = 10;
        mockLineFitterInstance.maxx = 20;
        mockLineFitterInstance.count = 2;
        mockLineFitterInstance.f = jest.fn(x => {
            if (x === 10) return 30;
            if (x === 20) return 50;
            return x * 2 + 10;
        });
        mockXScale.getPixelForValue = jest.fn(val => {
            if (val === 10) return 100;
            if (val === 20) return 200;
            return val * 10;
        });
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => {
            if (val === 30) return 200;
            if (val === 50) return 300;
            return val * 10;
        });

        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);

        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(2);
        expect(drawingUtils.setLineStyle).toHaveBeenCalledWith(mockCtx, 'dashed');
        expect(drawingUtils.drawTrendline).toHaveBeenCalled();
        expect(labelUtils.addTrendlineLabel).not.toHaveBeenCalled(); // No label should be added
    });

    test('Time scale with array of numbers and no label property (issue #118)', () => {
        // Test case for time scale with array data (like lineChartTypeTime.html)
        mockXScale.options.type = 'time';
        mockDataset.trendlineLinear = {
            lineStyle: 'dotted',
            width: 2
        };
        mockDataset.data = [75, 64, 52, 23, 44]; // Just numbers like in the example
        mockDatasetMeta.data = [75, 64, 52, 23, 44];
        mockDatasetMeta.controller.chart.data.labels = [
            '2025-03-01T00:00:00',
            '2025-03-02T00:00:00', 
            '2025-03-03T00:00:00',
            '2025-03-04T00:00:00',
            '2025-03-05T00:00:00'
        ];
        
        const date1 = new Date('2025-03-01T00:00:00').getTime();
        const date5 = new Date('2025-03-05T00:00:00').getTime();
        
        mockLineFitterInstance.minx = date1;
        mockLineFitterInstance.maxx = date5;
        mockLineFitterInstance.count = 5;
        mockLineFitterInstance.f = jest.fn(x => {
            if (x === date1) return 75;
            if (x === date5) return 44;
            return 50; // approximation
        });
        mockXScale.getPixelForValue = jest.fn(val => {
            if (val === date1) return 100;
            if (val === date5) return 300;
            return 200;
        });
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => {
            if (val === 75) return 200;
            if (val === 44) return 250;
            return 225;
        });

        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);

        expect(mockLineFitterInstance.add).toHaveBeenCalledTimes(5);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(date1, 75);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(new Date('2025-03-02T00:00:00').getTime(), 64);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(new Date('2025-03-03T00:00:00').getTime(), 52);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(new Date('2025-03-04T00:00:00').getTime(), 23);
        expect(mockLineFitterInstance.add).toHaveBeenCalledWith(new Date('2025-03-05T00:00:00').getTime(), 44);
        expect(drawingUtils.setLineStyle).toHaveBeenCalledWith(mockCtx, 'dotted');
        expect(drawingUtils.drawTrendline).toHaveBeenCalled();
        expect(labelUtils.addTrendlineLabel).not.toHaveBeenCalled(); // No label should be added
    });

    /**
     * Regression: the y scale must be the one Chart.js bound the dataset to
     * (meta.yScale), not a scale found by id. Chart.js merges a default `y`
     * scale into every cartesian chart, so `scales['y']` resolves even when the
     * user named their axis `count` — and that default scale is not the one the
     * data is plotted against, so the trendline is mapped outside the chart
     * area and clipped away entirely.
     */
    test('uses the y scale Chart.js bound to the dataset, not a scale named "y"', () => {
        const bound = {
            id: 'count',
            axis: 'y',
            getPixelForValue: jest.fn((value) => value * 10),
            getValueForPixel: jest.fn((pixel) => pixel / 10),
        };
        const unusedDefault = {
            id: 'y',
            axis: 'y',
            getPixelForValue: jest.fn(() => 9999),
            getValueForPixel: jest.fn(() => 9999),
        };
        mockDatasetMeta.yScale = bound;
        mockDatasetMeta.controller.chart.scales = { y: unusedDefault };
        mockLineFitterInstance.minx = 10;
        mockLineFitterInstance.maxx = 30;
        mockLineFitterInstance.count = 3;

        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);

        expect(bound.getPixelForValue).toHaveBeenCalled();
        expect(unusedDefault.getPixelForValue).not.toHaveBeenCalled();
    });
});

describe('collectDataPoints', () => {
    let mockXScale;
    let mockDataset;

    beforeEach(() => {
        mockXScale = {
            options: { type: 'linear' },
        };
        mockDataset = {
            data: [
                { x: 10, y: 30 },
                { x: 20, y: 50 },
                { x: 30, y: 70 },
            ],
        };
    });

    test('adds all valid object data points to fitter', () => {
        const fitter = new (jest.requireActual("../utils/lineFitter").LineFitter)();
        collectDataPoints(fitter, mockDataset, 0, 0, true, mockXScale, 'x', 'y', []);
        expect(fitter.count).toBe(3);
        expect(fitter.sumx).toBe(60);
        expect(fitter.sumy).toBe(150);
    });

    test('skips null and undefined data points', () => {
        mockDataset.data = [
            { x: 10, y: 30 },
            null,
            { x: 20, y: 50 },
            undefined,
            { x: 30, y: 70 },
        ];
        const fitter = new (jest.requireActual("../utils/lineFitter").LineFitter)();
        collectDataPoints(fitter, mockDataset, 0, 0, true, mockXScale, 'x', 'y', []);
        expect(fitter.count).toBe(3);
        expect(fitter.sumx).toBe(60);
        expect(fitter.sumy).toBe(150);
    });

    test('positive trendoffset skips initial data points', () => {
        const fitter = new (jest.requireActual("../utils/lineFitter").LineFitter)();
        collectDataPoints(fitter, mockDataset, 1, 1, true, mockXScale, 'x', 'y', []);
        expect(fitter.count).toBe(2);
        expect(fitter.sumx).toBe(50);
        expect(fitter.sumy).toBe(120);
    });

    test('negative trendoffset skips trailing data points', () => {
        const fitter = new (jest.requireActual("../utils/lineFitter").LineFitter)();
        collectDataPoints(fitter, mockDataset, -1, 0, true, mockXScale, 'x', 'y', []);
        expect(fitter.count).toBe(2);
        expect(fitter.sumx).toBe(30);
        expect(fitter.sumy).toBe(80);
    });

    test('handles array of numbers (non-object data)', () => {
        mockDataset.data = [10, 20, 30, 40, 50];
        const fitter = new (jest.requireActual("../utils/lineFitter").LineFitter)();
        collectDataPoints(fitter, mockDataset, 0, 0, false, mockXScale, 'x', 'y', []);
        expect(fitter.count).toBe(5);
        // x-values are indices: 0,1,2,3,4
        expect(fitter.sumx).toBe(10);
        expect(fitter.sumy).toBe(150);
    });

    test('skips NaN values in array data', () => {
        mockDataset.data = [10, null, 30, undefined, 50];
        const fitter = new (jest.requireActual("../utils/lineFitter").LineFitter)();
        collectDataPoints(fitter, mockDataset, 0, 0, false, mockXScale, 'x', 'y', []);
        expect(fitter.count).toBe(3);
        expect(fitter.sumx).toBe(6); // indices 0, 2, 4
        expect(fitter.sumy).toBe(90);
    });

    test('handles time scale with object data', () => {
        mockXScale.options.type = 'time';
        const date1 = new Date('2023-01-01T00:00:00.000Z');
        const date2 = new Date('2023-01-02T00:00:00.000Z');
        mockDataset.data = [
            { x: date1.toISOString(), y: 10 },
            { x: date2.toISOString(), y: 20 },
        ];
        const fitter = new (jest.requireActual("../utils/lineFitter").LineFitter)();
        collectDataPoints(fitter, mockDataset, 0, 0, true, mockXScale, 'x', 'y', []);
        expect(fitter.count).toBe(2);
        expect(fitter.sumx).toBe(date1.getTime() + date2.getTime());
        expect(fitter.sumy).toBe(30);
    });

    test('handles time scale with array data using chart labels', () => {
        mockXScale.options.type = 'timeseries';
        mockDataset.data = [75, 64, 52];
        const chartLabels = [
            '2025-03-01T00:00:00',
            '2025-03-02T00:00:00',
            '2025-03-03T00:00:00',
        ];
        const fitter = new (jest.requireActual("../utils/lineFitter").LineFitter)();
        collectDataPoints(fitter, mockDataset, 0, 0, false, mockXScale, 'x', 'y', chartLabels);
        expect(fitter.count).toBe(3);
        expect(fitter.sumx).toBe(
            new Date('2025-03-01T00:00:00').getTime() +
            new Date('2025-03-02T00:00:00').getTime() +
            new Date('2025-03-03T00:00:00').getTime()
        );
        expect(fitter.sumy).toBe(191);
    });

    test('skips points with missing x or y in object data', () => {
        mockDataset.data = [
            { x: 10, y: 30 },
            { x: 20 },       // missing y
            { y: 70 },       // missing x
            { value: 90 },   // wrong key
            { x: 40, y: 80 },
        ];
        const fitter = new (jest.requireActual("../utils/lineFitter").LineFitter)();
        collectDataPoints(fitter, mockDataset, 0, 0, true, mockXScale, 'x', 'y', []);
        expect(fitter.count).toBe(2);
        expect(fitter.sumx).toBe(50);
        expect(fitter.sumy).toBe(110);
    });

    test('uses custom xAxisKey and yAxisKey', () => {
        mockDataset.data = [
            { customX: 5, customY: 15 },
            { customX: 10, customY: 25 },
        ];
        const fitter = new (jest.requireActual("../utils/lineFitter").LineFitter)();
        collectDataPoints(fitter, mockDataset, 0, 0, true, mockXScale, 'customX', 'customY', []);
        expect(fitter.count).toBe(2);
        expect(fitter.sumx).toBe(15);
        expect(fitter.sumy).toBe(40);
    });
});
describe('addFitter - Exponential Trendlines', () => {
    let mockCtx;
    let mockDatasetMeta;
    let mockDataset;
    let mockXScale;
    let mockYScale;
    let mockExponentialFitterInstance;

    beforeEach(() => {
        jest.clearAllMocks();
        
        // Mock ExponentialFitter instance
        mockExponentialFitterInstance = {
            add: jest.fn(),
            f: jest.fn(x => 2 * Math.exp(0.5 * x)), // Example: y = 2 * e^(0.5x)
            coefficient: jest.fn(() => 2),
            growthRate: jest.fn(() => 0.5),
            scale: jest.fn(() => 0.5),
            minx: undefined,
            maxx: undefined,
            count: 0,
            hasValidData: true
        };
        ExponentialFitter.mockImplementation(() => mockExponentialFitterInstance);
        
        mockCtx = {
            save: jest.fn(), translate: jest.fn(), rotate: jest.fn(), fillText: jest.fn(),
            measureText: jest.fn(() => ({ width: 50 })), font: '', fillStyle: '',
            strokeStyle: '', lineWidth: 0, beginPath: jest.fn(), moveTo: jest.fn(),
            lineTo: jest.fn(), stroke: jest.fn(), restore: jest.fn(), setLineDash: jest.fn(),
        };
        
        mockDatasetMeta = {
            controller: {
                chart: {
                    scales: { 'y': { getPixelForValue: jest.fn(val => val * 10), getValueForPixel: jest.fn(pixel => pixel / 10) } },
                    options: { parsing: { xAxisKey: 'x', yAxisKey: 'y' } },
                    chartArea: { top: 50, bottom: 450, left: 50, right: 750, width: 700, height: 400 },
                    data: { labels: [] }
                }
            },
            data: [{x:0, y:0}]
        };
        
        mockXScale = {
            getPixelForValue: jest.fn(val => val * 10),
            getValueForPixel: jest.fn(pixel => pixel / 10),
            options: { type: 'linear' }
        };
        
        mockYScale = { 
            getPixelForValue: jest.fn(val => val * 10), 
            getValueForPixel: jest.fn(pixel => pixel / 10) 
        };
        
        mockDataset = {
            data: [ { x: 0, y: 2 }, { x: 1, y: 3.3 }, { x: 2, y: 5.4 } ], // Exponential-like data
            yAxisID: 'y',
            borderColor: 'blue',
            borderWidth: 2,
            trendlineExponential: {
                colorMin: 'red',
                colorMax: 'red',
                width: 3,
                lineStyle: 'solid',
                fillColor: false,
                trendoffset: 0,
                projection: false,
                xAxisKey: 'x',
                yAxisKey: 'y',
                label: {
                    display: true,
                    text: 'Exponential Trend',
                    color: 'black',
                    offset: 5,
                    displayValue: true,
                    font: { family: 'Arial', size: 12 }
                }
            }
        };
    });

    test('Basic exponential trendline rendering', () => {
        mockDatasetMeta.data = [{x:0, y:2}];
        mockExponentialFitterInstance.minx = 0;
        mockExponentialFitterInstance.maxx = 2;
        mockExponentialFitterInstance.count = 3;
        mockExponentialFitterInstance.f = jest.fn(x => 2 * Math.exp(0.5 * x));

        mockXScale.getPixelForValue = jest.fn(val => {
            if (val === 0) return 50;
            if (val === 2) return 250;
            return val * 100 + 50;
        });

        // y = 2 at x = 0 → 160 px, y = 2e at x = 2 → 297.5 px. The whole curve
        // stays inside the chart area (top 50, bottom 450).
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => 80 + val * 40);

        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);

        expect(ExponentialFitter).toHaveBeenCalledTimes(1);
        expect(mockExponentialFitterInstance.add).toHaveBeenCalledTimes(3);
        expect(mockExponentialFitterInstance.add).toHaveBeenCalledWith(0, 2);
        expect(mockExponentialFitterInstance.add).toHaveBeenCalledWith(1, 3.3);
        expect(mockExponentialFitterInstance.add).toHaveBeenCalledWith(2, 5.4);

        // An exponential fit is a curve: it must be sampled, not drawn as the
        // chord between its endpoints.
        expect(drawingUtils.drawTrendline).not.toHaveBeenCalled();
        expect(drawingUtils.drawTrendlinePath).toHaveBeenCalledTimes(1);

        const { polylines } = drawingUtils.drawTrendlinePath.mock.calls[0][0];
        expect(polylines).toHaveLength(1);
        expect(polylines[0][0]).toEqual({ x: 50, y: 160 });
        expect(polylines[0][polylines[0].length - 1].x).toBe(250);
        expect(polylines[0][polylines[0].length - 1].y).toBeCloseTo(297.46, 2);
        expect(polylines[0].length).toBe(EXPONENTIAL_CURVE_SEGMENTS + 1);

        // The midpoint follows the curve, not the chord: at x = 1 the fit is
        // 2e^0.5 ≈ 3.297 → 211.9 px, while the chord midpoint would be ~228.7.
        expect(polylines[0][EXPONENTIAL_CURVE_SEGMENTS / 2].y).toBeCloseTo(211.9, 1);
    });

    test('Exponential trendline with label showing coefficient and growth rate', () => {
        mockDatasetMeta.data = [{x:0, y:2}];
        mockExponentialFitterInstance.minx = 0;
        mockExponentialFitterInstance.maxx = 2;
        mockExponentialFitterInstance.count = 3;
        mockExponentialFitterInstance.coefficient = jest.fn(() => 2.05);
        mockExponentialFitterInstance.growthRate = jest.fn(() => 0.48);
        mockExponentialFitterInstance.f = jest.fn(x => {
            if (x === 0) return 2;
            if (x === 2) return 5.4;
            return 2.05 * Math.exp(0.48 * x);
        });
        
        mockXScale.getPixelForValue = jest.fn(val => val * 100 + 50);
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => val * 100);
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(labelUtils.addTrendlineLabel).toHaveBeenCalledWith(
            mockCtx,
            expect.objectContaining({
                label: 'Exponential Trend (a=2.05, b=0.48)',
                labelColor: 'black',
                family: 'Arial',
                size: 12,
                offset: 5,
            })
        );
    });

    test('Exponential trendline checks projection configuration', () => {
        mockDataset.trendlineExponential.projection = true;
        mockDatasetMeta.data = [{x:0, y:2}];
        mockExponentialFitterInstance.minx = 0;
        mockExponentialFitterInstance.maxx = 2;
        mockExponentialFitterInstance.count = 3;
        mockExponentialFitterInstance.f = jest.fn(x => 2 * Math.exp(0.5 * x));
        
        mockXScale.getValueForPixel = jest.fn(pixel => pixel / 100);
        mockXScale.getPixelForValue = jest.fn(val => val * 100);
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => val * 100);
        mockDatasetMeta.controller.chart.scales.y.getValueForPixel = jest.fn(pixel => pixel / 100);
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);

        // Projection samples the curve across the chart area, not the data range
        expect(mockXScale.getValueForPixel).toHaveBeenCalledWith(50); // left boundary
        expect(mockXScale.getValueForPixel).toHaveBeenCalledWith(750); // right boundary
        expect(drawingUtils.drawTrendlinePath).toHaveBeenCalledTimes(1);
    });

    test('Exponential trendline with fill color', () => {
        mockDataset.trendlineExponential.fillColor = 'rgba(255,0,0,0.2)';
        mockDatasetMeta.data = [{x:0, y:2}];
        mockExponentialFitterInstance.minx = 0;
        mockExponentialFitterInstance.maxx = 2;
        mockExponentialFitterInstance.count = 3;
        mockExponentialFitterInstance.f = jest.fn(x => {
            if (x === 0) return 2;
            if (x === 2) return 5.4;
            return 2 * Math.exp(0.5 * x);
        });
        
        mockXScale.getPixelForValue = jest.fn(val => val * 100 + 50);
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => val * 100);
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(drawingUtils.fillBelowTrendline).not.toHaveBeenCalled();
        expect(drawingUtils.fillBelowTrendlinePath).toHaveBeenCalledWith(
            expect.objectContaining({
                ctx: mockCtx,
                drawBottom: mockDatasetMeta.controller.chart.chartArea.bottom,
                fillColor: 'rgba(255,0,0,0.2)',
            })
        );
    });

    test('Exponential trendline with insufficient data points', () => {
        mockDataset.data = [{ x: 0, y: 2 }]; // Only one data point
        mockExponentialFitterInstance.count = 1;
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(drawingUtils.drawTrendline).not.toHaveBeenCalled();
        expect(labelUtils.addTrendlineLabel).not.toHaveBeenCalled();
    });

    test('Exponential trendline with trendoffset', () => {
        mockDataset.trendlineExponential.trendoffset = 1;
        mockDataset.data = [{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 4 }];
        mockDatasetMeta.data = [{x:0, y:1}];
        mockExponentialFitterInstance.minx = 1;
        mockExponentialFitterInstance.maxx = 2;
        mockExponentialFitterInstance.count = 2;
        mockExponentialFitterInstance.f = jest.fn(x => {
            if (x === 1) return 2;
            if (x === 2) return 4;
            return Math.exp(x);
        });
        
        mockXScale.getPixelForValue = jest.fn(val => val * 100 + 50);
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => val * 100);
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(mockExponentialFitterInstance.add).toHaveBeenCalledTimes(2);
        expect(mockExponentialFitterInstance.add).toHaveBeenCalledWith(1, 2);
        expect(mockExponentialFitterInstance.add).toHaveBeenCalledWith(2, 4);
        expect(mockExponentialFitterInstance.add).not.toHaveBeenCalledWith(0, 1);
    });

    test('Exponential trendline with invalid data (hasValidData = false)', () => {
        mockDataset.data = [{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 2, y: -5 }, { x: 3, y: 16 }];
        mockDatasetMeta.data = [{x:0, y:1}];
        mockExponentialFitterInstance.hasValidData = false;
        mockExponentialFitterInstance.count = 3;
        mockExponentialFitterInstance.minx = 0;
        mockExponentialFitterInstance.maxx = 2;
        mockExponentialFitterInstance.f = jest.fn(() => 0);

        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);

        expect(drawingUtils.drawTrendline).not.toHaveBeenCalled();
        expect(drawingUtils.drawTrendlinePath).not.toHaveBeenCalled();
        expect(labelUtils.addTrendlineLabel).not.toHaveBeenCalled();
    });

    test('Exponential trendline still draws for positive data (regression guard)', () => {
        mockDatasetMeta.data = [{x:0, y:2}];
        mockExponentialFitterInstance.minx = 0;
        mockExponentialFitterInstance.maxx = 2;
        mockExponentialFitterInstance.count = 3;
        mockExponentialFitterInstance.f = jest.fn(x => 2 * Math.exp(0.5 * x));

        mockXScale.getPixelForValue = jest.fn(val => {
            if (val === 0) return 50;
            if (val === 2) return 250;
            return val * 100 + 50;
        });
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => 80 + val * 40);

        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);

        expect(drawingUtils.drawTrendlinePath).toHaveBeenCalledTimes(1);
        expect(labelUtils.addTrendlineLabel).toHaveBeenCalled();
    });

    test('Exponential trendline with time scale', () => {
        mockXScale.options.type = 'time';
        const date1 = new Date('2023-01-01T00:00:00.000Z');
        const date2 = new Date('2023-01-02T00:00:00.000Z');
        const date3 = new Date('2023-01-03T00:00:00.000Z');
        
        mockDataset.data = [
            { x: date1.toISOString(), y: 2 },
            { x: date2.toISOString(), y: 4 },
            { x: date3.toISOString(), y: 8 }
        ];
        mockDatasetMeta.data = [{ x: date1.toISOString(), y: 2 }];
        
        const date1Ts = date1.getTime();
        const date3Ts = date3.getTime();
        
        mockExponentialFitterInstance.minx = date1Ts;
        mockExponentialFitterInstance.maxx = date3Ts;
        mockExponentialFitterInstance.count = 3;
        mockExponentialFitterInstance.f = jest.fn(x => {
            if (x === date1Ts) return 2;
            if (x === date3Ts) return 8;
            return 2 * Math.exp(0.693 * (x - date1Ts) / (24 * 60 * 60 * 1000));
        });
        
        mockXScale.getPixelForValue = jest.fn(val => val / 1000000);
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => val * 100);
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(mockExponentialFitterInstance.add).toHaveBeenCalledTimes(3);
        expect(mockExponentialFitterInstance.add).toHaveBeenCalledWith(date1Ts, 2);
        expect(mockExponentialFitterInstance.add).toHaveBeenCalledWith(date2.getTime(), 4);
        expect(mockExponentialFitterInstance.add).toHaveBeenCalledWith(date3Ts, 8);
    });

    test('Exponential trendline with minimal configuration (no label)', () => {
        mockDataset.trendlineExponential = {
            colorMin: 'blue',
            width: 2,
            lineStyle: 'dashed'
        };
        mockDataset.data = [{ x: 0, y: 1 }, { x: 1, y: 2 }];
        mockDatasetMeta.data = [{x:0, y:1}];
        mockExponentialFitterInstance.minx = 0;
        mockExponentialFitterInstance.maxx = 1;
        mockExponentialFitterInstance.count = 2;
        mockExponentialFitterInstance.f = jest.fn(x => Math.exp(x));
        
        mockXScale.getPixelForValue = jest.fn(val => val * 100 + 50);
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => val * 100);
        
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale);
        
        expect(drawingUtils.setLineStyle).toHaveBeenCalledWith(mockCtx, 'dashed');
        expect(drawingUtils.drawTrendlinePath).toHaveBeenCalled();
        expect(labelUtils.addTrendlineLabel).not.toHaveBeenCalled();
    });

    test('samples the curve once per update, not once per animation frame', () => {
        mockDatasetMeta.data = [{x:0, y:1}];
        mockExponentialFitterInstance.minx = 0;
        mockExponentialFitterInstance.maxx = 2;
        mockExponentialFitterInstance.count = 2;
        mockExponentialFitterInstance.f = jest.fn(x => 2 * Math.exp(0.5 * x));
        // Keep the whole curve inside the chart area (left 50, right 750,
        // top 50, bottom 450) so it is drawn on both frames.
        mockXScale.getPixelForValue = jest.fn(val => 50 + val * 100);
        mockDatasetMeta.controller.chart.scales.y.getPixelForValue = jest.fn(val => 100 + val * 10);

        const fitCache = new Map();
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale, fitCache);
        addFitter(mockDatasetMeta, mockCtx, mockDataset, mockXScale, mockYScale, fitCache);

        expect(mockExponentialFitterInstance.f).toHaveBeenCalledTimes(EXPONENTIAL_CURVE_SEGMENTS + 1);
        expect(drawingUtils.drawTrendlinePath).toHaveBeenCalledTimes(2);
    });
});

describe('calculateProjectedCoordinates', () => {
    const mockXScale = {
        getValueForPixel: jest.fn(p => 10 + p * 2),  // linear mock: pixel -> value
        getPixelForValue: jest.fn(v => (v - 10) / 2), // inverse
    };
    const mockYScale = {
        getValueForPixel: jest.fn(p => 50 - p * 3),  // linear mock: pixel -> value
        getPixelForValue: jest.fn(v => (50 - v) / 3), // inverse
    };
    const chartArea = { top: 0, bottom: 100, left: 0, right: 50 };

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('non-projection mode (trendlineConfig.projection = false)', () => {
        test('returns pixel coordinates from fitter.minx/maxx using fitter.f()', () => {
            const fitter = {
                minx: 10,
                maxx: 30,
                f: jest.fn(x => x * 2 + 5), // f(10)=25, f(30)=65
            };
            const result = calculateProjectedCoordinates(
                fitter, { projection: false },
                mockXScale, mockYScale, chartArea
            );
            expect(fitter.f).toHaveBeenCalledWith(10);
            expect(fitter.f).toHaveBeenCalledWith(30);
            expect(mockXScale.getPixelForValue).toHaveBeenCalledWith(10);
            expect(mockXScale.getPixelForValue).toHaveBeenCalledWith(30);
            expect(mockYScale.getPixelForValue).toHaveBeenCalledWith(25);
            expect(mockYScale.getPixelForValue).toHaveBeenCalledWith(65);
            expect(result.x1_px).toBeCloseTo(0);
            expect(result.y1_px).toBeCloseTo(8.333, 3);
            expect(result.x2_px).toBeCloseTo(10);
            expect(result.y2_px).toBeCloseTo(-5);
        });

        test('calls fitter.f() and x/y scale pixel conversions', () => {
            const fitter = {
                minx: 5,
                maxx: 15,
                f: jest.fn(x => 100 - x),
            };
            calculateProjectedCoordinates(
                fitter, { projection: false },
                mockXScale, mockYScale, chartArea
            );
            expect(fitter.f).toHaveBeenCalledTimes(2);
            expect(fitter.f).toHaveBeenCalledWith(5);
            expect(fitter.f).toHaveBeenCalledWith(15);
            expect(mockXScale.getPixelForValue).toHaveBeenCalledTimes(2);
            expect(mockYScale.getPixelForValue).toHaveBeenCalledTimes(2);
        });
    });

    describe('projection mode (trendlineConfig.projection = true)', () => {
        describe('linear with positive slope', () => {
            test('calculates coordinates using slope/intercept intersection with chart area', () => {
                const fitter = {
                    slope: jest.fn(() => 2),
                    intercept: jest.fn(() => 10),
                    f: jest.fn(x => 2 * x + 10),
                };
                const result = calculateProjectedCoordinates(
                    fitter, { projection: true },
                    mockXScale, mockYScale, chartArea
                );
                // slope=2, intercept=10
                // chartArea top=0 → val_y = 50, x_at_top = (50-10)/2 = 20
                // chartArea bottom=100 → val_y = -250? getValueForPixel(100)=50-300=-250? Nej...
                // yScale.getValueForPixel(0) = (50-0)/3 = 16.667
                // yScale.getValueForPixel(100) = (50-100)/3 = -16.667
                // Wait, let me recalculate...
                // getValueForPixel(p) = 50 - p*3
                // top=0 → val_y_top = 50
                // bottom=100 → val_y_bottom = 50-300 = -250
                // x_at_top = (50-10)/2 = 20
                // x_at_bottom = (-250-10)/2 = -130
                // Also fits at chartArea left/right edges via fitter.f
                // f(10) = 30, f(110) = 230 (these are left/right)
                // Then dedup + filter...
                expect(fitter.slope).toHaveBeenCalled();
                expect(fitter.intercept).toHaveBeenCalled();
                expect(fitter.f).toHaveBeenCalled();
                expect(isFinite(result.x1_px)).toBe(true);
                expect(isFinite(result.y1_px)).toBe(true);
                expect(isFinite(result.x2_px)).toBe(true);
                expect(isFinite(result.y2_px)).toBe(true);
            });
        });

        describe('linear with zero slope (horizontal)', () => {
            test('uses intercept for y-coordinate with chartArea edges for x', () => {
                const fitter = {
                    slope: jest.fn(() => 0),
                    intercept: jest.fn(() => 25),
                    f: jest.fn(x => 25), // f(10)=25, f(110)=25
                };
                const result = calculateProjectedCoordinates(
                    fitter, { projection: true },
                    mockXScale, mockYScale, chartArea
                );
                // slope=0 -> enters the else branch (horizontal line)
                // points: {x: 10, y: 25} and {x: 110, y: 25}
                // Then also fitter.f(10)=25, fitter.f(110)=25 via the second push
                // After dedup: two unique points (10,25) and (110,25) sorted by x
                expect(fitter.slope).toHaveBeenCalled();
                expect(fitter.intercept).toHaveBeenCalled();
                expect(isFinite(result.x1_px)).toBe(true);
                expect(isFinite(result.y1_px)).toBe(true);
            });
        });

        describe('linear with negative slope', () => {
            test('handles negative slope correctly', () => {
                const fitter = {
                    slope: jest.fn(() => -0.5),
                    intercept: jest.fn(() => 30),
                    f: jest.fn(x => -0.5 * x + 30),
                };
                const result = calculateProjectedCoordinates(
                    fitter, { projection: true },
                    mockXScale, mockYScale, chartArea
                );
                // slope=-0.5 -> |slope| > 1e-6, enters slope/intercept branch
                // val_y_top=50, x_at_top=(50-30)/(-0.5) = -40
                // val_y_bottom=-250, x_at_bottom=(-250-30)/(-0.5) = 560
                // fitter.f(10)=25, fitter.f(110)= -25
                // filter: x between 10 and 110, y between... 
                // actualChartMinY = min(50, -250) = -250
                // actualChartMaxY = max(50, -250) = 50
                // So valid points: x between 10 and 110, y between -250 and 50
                // (-40, 50) -> x=-40 < 10 -> filtered out
                // (560, -250) -> x=560 > 110 -> filtered out
                // (10, 25) -> valid
                // (110, -25) -> valid
                // After dedup: 2 valid points
                expect(fitter.slope).toHaveBeenCalled();
                expect(fitter.intercept).toHaveBeenCalled();
                expect(isFinite(result.x1_px)).toBe(true);
                expect(isFinite(result.y1_px)).toBe(true);
                expect(isFinite(result.x2_px)).toBe(true);
                expect(isFinite(result.y2_px)).toBe(true);
            });
        });

        describe('when not enough valid points', () => {
            test('returns NaN for all coordinates when fitter.f() returns Infinity', () => {
                // A line far above the visible y range: both edge points are out
                // of the area, so there is nothing to draw.
                const fitter = {
                    slope: jest.fn(() => 1),
                    intercept: jest.fn(() => 1000),
                    minx: 10,
                    maxx: 30,
                    f: jest.fn(x => x + 1000),
                };
                const result = calculateProjectedCoordinates(
                    fitter, { projection: true },
                    mockXScale, mockYScale, chartArea
                );
                expect(isNaN(result.x1_px)).toBe(true);
                expect(isNaN(result.y1_px)).toBe(true);
                expect(isNaN(result.x2_px)).toBe(true);
                expect(isNaN(result.y2_px)).toBe(true);
            });
        });

        // Regression tests for issue #147: near-zero slope detection with time-scale axes.
        // With time-scale x-values (~1.7e12 ms), even visually significant slopes have
        // absolute values well below 1e-6. The old absolute threshold incorrectly treated
        // them as horizontal lines, producing intercept-based points far outside the y-axis
        // range and causing the trendline to not render.
        describe('issue #147: relative near-zero slope threshold with time-scale axes', () => {
            // Helper to build a time-scale mock spanning from X_MIN to X_MAX across 700px.
            const makeXScale = (xMin, xMax) => {
                const pxPerMs = (xMax - xMin) / 700;
                return {
                    getValueForPixel: jest.fn(p => xMin + p * pxPerMs),
                    getPixelForValue: jest.fn(v => (v - xMin) / pxPerMs),
                };
            };
            // Helper to build a y-scale mock from min to max across 400px.
            const makeYScale = (yMin, yMax) => {
                const valPerPx = (yMax - yMin) / 400;
                return {
                    getValueForPixel: jest.fn(p => yMax - p * valPerPx),
                    getPixelForValue: jest.fn(v => (yMax - v) / valPerPx),
                    min: yMin,
                    max: yMax,
                };
            };
            const tsChartArea = { top: 0, bottom: 400, left: 0, right: 700 };

            beforeEach(() => {
                jest.clearAllMocks();
            });

            test('DS1: small slope renders when x-axis is expanded by another dataset', () => {
                // DS1 from issue #147: slope=-5.4e-11, intercept=109.27, y-axis [0, 20].
                // DS1's own data spans 2024-06 to 2026-05, but when DS2 (starting 2022-05)
                // is visible, the x-axis expands leftward. f(x_left) at 2022 exceeds y_max=20,
                // and the old intercept fallback (109.27) is always out of range.
                // With the old code: only 1 valid point -> trendline not rendered.
                // With the fix: y-axis intersection points provide 2 valid points.
                const xMin = 1653524400000; // 2022-05-26 (expanded by DS2)
                const xMax = 1748491200000; // 2026-05-29
                const fitter = {
                    slope: jest.fn(() => -5.4e-11),
                    intercept: jest.fn(() => 109.27),
                    minx: 1718022000000, // DS1's actual first point
                    maxx: 1748491200000,
                    f: jest.fn(x => -5.4e-11 * x + 109.27),
                };
                const result = calculateProjectedCoordinates(
                    fitter, { projection: true },
                    makeXScale(xMin, xMax), makeYScale(0, 18), tsChartArea
                );
                expect(fitter.slope).toHaveBeenCalled();
                expect(isFinite(result.x1_px)).toBe(true);
                expect(isFinite(result.y1_px)).toBe(true);
                expect(isFinite(result.x2_px)).toBe(true);
                expect(isFinite(result.y2_px)).toBe(true);
            });

            test('DS3: trendline renders with small y-range [0, 1] and narrow x-range', () => {
                // DS3 from issue #147: slope=-8.02e-12, intercept=14.234, y-axis [0, 1].
                // DS3's data spans 2024-06-10 to 2026-05-29.
                // Old code: abs(slope)=8e-12 < 1e-6 -> near-zero branch -> intercept=14.234
                // is way outside [0,1], and f(x_max)≈-0.04 is below 0 -> only 1 valid point
                // -> trendline never renders (even when DS3 is the only dataset).
                // Fix: slope*xRange ≈ -2.4, not negligible vs yRange=1 -> uses intersection.
                const xMin = 1718022000000; // 2024-06-10 (DS3's own range)
                const xMax = 1780044540000; // 2026-05-29
                const fitter = {
                    slope: jest.fn(() => -8.02e-12),
                    intercept: jest.fn(() => 14.234),
                    minx: xMin,
                    maxx: xMax,
                    f: jest.fn(x => -8.02e-12 * x + 14.234),
                };
                const result = calculateProjectedCoordinates(
                    fitter, { projection: true },
                    makeXScale(xMin, xMax), makeYScale(0, 1), tsChartArea
                );
                expect(fitter.slope).toHaveBeenCalled();
                expect(isFinite(result.x1_px)).toBe(true);
                expect(isFinite(result.y1_px)).toBe(true);
                expect(isFinite(result.x2_px)).toBe(true);
                expect(isFinite(result.y2_px)).toBe(true);
            });

            test('genuinely flat data (slope ≈ 0) still uses horizontal shortcut', () => {
                // slope so small that slope * xRange is negligible vs yRange
                const xMin = 1718022000000;
                const xMax = 1748491200000;
                const fitter = {
                    slope: jest.fn(() => 1e-20),
                    intercept: jest.fn(() => 15),
                    minx: xMin,
                    maxx: xMax,
                    f: jest.fn(() => 15),
                };
                const result = calculateProjectedCoordinates(
                    fitter, { projection: true },
                    makeXScale(xMin, xMax), makeYScale(0, 20), tsChartArea
                );
                // Horizontal line at y=15, within [0,20] -> should render
                expect(isFinite(result.x1_px)).toBe(true);
                expect(isFinite(result.y1_px)).toBe(true);
                expect(isFinite(result.x2_px)).toBe(true);
                expect(isFinite(result.y2_px)).toBe(true);
            });
        });
    });
});

/**
 * Edge cases that addFitter must survive without drawing:
 * datasets that are entirely null, and trendlines that fall outside the
 * chart area (Li-Yang/Barsky rejects them, including the parallel-edge path).
 */
describe('addFitter - empty and out-of-area datasets', () => {
    let mockCtx;
    let mockDatasetMeta;
    let mockXScale;
    let mockYScale;
    let fitter;

    beforeEach(() => {
        jest.clearAllMocks();

        fitter = {
            add: jest.fn(),
            f: jest.fn(() => 100),
            slope: jest.fn(() => 0),
            intercept: jest.fn(() => 100),
            fo: jest.fn(() => 0),
            scale: jest.fn(() => 0),
            minx: 0,
            maxx: 10,
            count: 0,
        };
        LineFitter.mockImplementation(() => fitter);

        mockCtx = {
            save: jest.fn(), translate: jest.fn(), rotate: jest.fn(), fillText: jest.fn(),
            measureText: jest.fn(() => ({ width: 50 })), font: '', fillStyle: '',
            strokeStyle: '', lineWidth: 0, beginPath: jest.fn(), moveTo: jest.fn(),
            lineTo: jest.fn(), stroke: jest.fn(), restore: jest.fn(),
        };

        mockDatasetMeta = {
            controller: {
                chart: {
                    scales: {
                        y: {
                            getPixelForValue: jest.fn(() => 600), // below chartArea.bottom (450)
                            getValueForPixel: jest.fn(() => 60),
                        },
                    },
                    options: {},
                    chartArea: { top: 50, bottom: 450, left: 50, right: 750, width: 700, height: 400 },
                    data: { labels: [] },
                },
            },
            data: [],
        };

        mockXScale = {
            getPixelForValue: jest.fn((value) => value * 10),
            getValueForPixel: jest.fn((pixel) => pixel / 10),
            options: { type: 'linear' },
        };
        mockYScale = mockDatasetMeta.controller.chart.scales.y;
    });

    test('dataset with only null values draws nothing', () => {
        const dataset = { data: [null, undefined, null], trendlineLinear: {}, borderColor: 'blue' };

        addFitter(mockDatasetMeta, mockCtx, dataset, mockXScale, mockYScale);

        expect(fitter.add).not.toHaveBeenCalled();
        expect(drawingUtils.drawTrendline).not.toHaveBeenCalled();
    });

    test('positive trendoffset past the last valid point draws nothing', () => {
        const dataset = {
            data: [1, 2, null, null],
            trendlineLinear: { trendoffset: 2 },
            borderColor: 'blue',
        };

        addFitter(mockDatasetMeta, mockCtx, dataset, mockXScale, mockYScale);

        expect(fitter.add).not.toHaveBeenCalled();
        expect(drawingUtils.drawTrendline).not.toHaveBeenCalled();
    });

    test('trendline entirely outside the chart area is clipped away', () => {
        // Horizontal line (slope 0) at y=100 rendered at pixel 600, i.e. below
        // chartArea.bottom -> the parallel-edge reject path in liangBarskyClip.
        fitter.count = 3;
        const dataset = { data: [1, 2, 3], trendlineLinear: {}, borderColor: 'blue' };

        addFitter(mockDatasetMeta, mockCtx, dataset, mockXScale, mockYScale);

        expect(fitter.add).toHaveBeenCalledTimes(3);
        expect(drawingUtils.drawTrendline).not.toHaveBeenCalled();
    });
});

describe('sampleExponentialPath', () => {
    const chartArea = { top: 0, bottom: 100, left: 0, right: 100 };

    // Identity scales: data values and pixels are the same number, so a point
    // can be asserted against the fit directly.
    const identityXScale = () => ({
        getValueForPixel: jest.fn(pixel => pixel),
        getPixelForValue: jest.fn(value => value),
    });
    const identityYScale = () => ({
        getPixelForValue: jest.fn(value => value),
    });

    test('samples the fit between minx and maxx when not projecting', () => {
        const fitter = { minx: 0, maxx: 10, f: jest.fn(x => 10 + x) };
        const points = sampleExponentialPath(fitter, { projection: false }, identityXScale(), identityYScale(), chartArea);

        expect(points).toHaveLength(EXPONENTIAL_CURVE_SEGMENTS + 1);
        expect(points[0]).toEqual({ x: 0, y: 10 });
        expect(points[points.length - 1]).toEqual({ x: 10, y: 20 });
        // Every sample sits on the fit, not on the chord between the endpoints.
        expect(points[EXPONENTIAL_CURVE_SEGMENTS / 2]).toEqual({ x: 5, y: 15 });
    });

    test('samples across the chart area when projecting', () => {
        const fitter = { minx: 100, maxx: 200, f: jest.fn(x => x) };
        const xScale = { getValueForPixel: jest.fn(pixel => pixel + 5), getPixelForValue: jest.fn(value => value) };

        const points = sampleExponentialPath(fitter, { projection: true }, xScale, identityYScale(), chartArea);

        expect(xScale.getValueForPixel).toHaveBeenCalledWith(chartArea.left);
        expect(xScale.getValueForPixel).toHaveBeenCalledWith(chartArea.right);
        expect(points[0].x).toBeCloseTo(5);
        expect(points[points.length - 1].x).toBeCloseTo(105);
    });

    test('returns no points when the fit has no x range', () => {
        const fitter = { minx: 5, maxx: 5, f: jest.fn(x => x) };
        expect(sampleExponentialPath(fitter, { projection: false }, identityXScale(), identityYScale(), chartArea)).toEqual([]);
    });

    test('marks values the scale cannot place as breaks instead of bridging them', () => {
        // A logarithmic axis has no pixel for zero or negative values.
        const yScale = { getPixelForValue: jest.fn(value => (value > 0 ? value : NaN)) };
        const fitter = { minx: 0, maxx: 10, f: jest.fn(x => x - 5) };

        const points = sampleExponentialPath(fitter, { projection: false }, identityXScale(), yScale, chartArea);

        expect(points.some(point => point === null)).toBe(true);
        expect(points[points.length - 1].x).toBe(10);
        expect(points[points.length - 1].y).toBe(5);
    });
});

describe('clipPolylineToArea', () => {
    const chartArea = { top: 0, bottom: 100, left: 0, right: 100 };

    test('keeps a polyline that is entirely inside the area', () => {
        const points = [{ x: 10, y: 10 }, { x: 50, y: 40 }, { x: 90, y: 70 }];
        expect(clipPolylineToArea(points, chartArea)).toEqual([points]);
    });

    test('clips the parts that fall outside the area', () => {
        const points = [{ x: -50, y: 50 }, { x: 50, y: 50 }, { x: 150, y: 50 }];

        const polylines = clipPolylineToArea(points, chartArea);

        expect(polylines).toHaveLength(1);
        expect(polylines[0][0]).toEqual({ x: 0, y: 50 });
        expect(polylines[0][polylines[0].length - 1]).toEqual({ x: 100, y: 50 });
    });

    test('drops a polyline that is entirely outside the area', () => {
        const points = [{ x: 10, y: 150 }, { x: 90, y: 150 }];
        expect(clipPolylineToArea(points, chartArea)).toEqual([]);
    });

    test('splits the path at a break instead of drawing across it', () => {
        const points = [{ x: 10, y: 10 }, { x: 20, y: 20 }, null, { x: 80, y: 80 }, { x: 90, y: 90 }];

        const polylines = clipPolylineToArea(points, chartArea);

        expect(polylines).toHaveLength(2);
        expect(polylines[0]).toEqual([{ x: 10, y: 10 }, { x: 20, y: 20 }]);
        expect(polylines[1]).toEqual([{ x: 80, y: 80 }, { x: 90, y: 90 }]);
    });

    test('returns nothing for a single visible point', () => {
        expect(clipPolylineToArea([null, { x: 50, y: 50 }, null], chartArea)).toEqual([]);
    });
});
