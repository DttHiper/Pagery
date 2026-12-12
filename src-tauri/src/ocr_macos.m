#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#import <CoreGraphics/CoreGraphics.h>
#import <ImageIO/ImageIO.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

static void pagery_collect_observations(NSArray *observations, NSMutableArray *dest) {
    for (VNRecognizedTextObservation *obs in observations) {
        NSArray<VNRecognizedText *> *candidates = [obs topCandidates:1];
        if (candidates.count == 0) {
            continue;
        }
        NSString *str = candidates[0].string;
        if (!str || str.length == 0) {
            continue;
        }
        NSString *trimmed = [str stringByTrimmingCharactersInSet:
            [NSCharacterSet whitespaceAndNewlineCharacterSet]];
        if (trimmed.length == 0) {
            continue;
        }

        CGRect box = obs.boundingBox; // bottom-left normalized [0..1]
        double x = box.origin.x;
        double y = 1.0 - (box.origin.y + box.size.height);
        double w = box.size.width;
        double h = box.size.height;
        if (w <= 0.0 || h <= 0.0) {
            continue;
        }

        [dest addObject:@{
            @"text": trimmed,
            @"x": @(x),
            @"y": @(y),
            @"width": @(w),
            @"height": @(h),
        }];
    }
}

static BOOL pagery_overlaps_any(NSDictionary *candidate, NSArray<NSDictionary *> *existing) {
    double cx1 = [candidate[@"x"] doubleValue];
    double cy1 = [candidate[@"y"] doubleValue];
    double cw = [candidate[@"width"] doubleValue];
    double ch = [candidate[@"height"] doubleValue];
    double cx2 = cx1 + cw;
    double cy2 = cy1 + ch;
    double cArea = cw * ch;
    if (cArea <= 1e-12) return YES;

    for (NSDictionary *other in existing) {
        double ox1 = [other[@"x"] doubleValue];
        double oy1 = [other[@"y"] doubleValue];
        double ow = [other[@"width"] doubleValue];
        double oh = [other[@"height"] doubleValue];
        double ox2 = ox1 + ow;
        double oy2 = oy1 + oh;
        double ix1 = cx1 > ox1 ? cx1 : ox1;
        double iy1 = cy1 > oy1 ? cy1 : oy1;
        double ix2 = cx2 < ox2 ? cx2 : ox2;
        double iy2 = cy2 < oy2 ? cy2 : oy2;
        if (ix2 <= ix1 || iy2 <= iy1) continue;
        double inter = (ix2 - ix1) * (iy2 - iy1);
        double oArea = ow * oh;
        double minArea = cArea < oArea ? cArea : oArea;
        if (minArea > 1e-12 && (inter / minArea) > 0.25) {
            return YES;
        }
    }
    return NO;
}

// Runs local offline macOS Vision OCR on a PNG or JPEG image byte buffer.
// Performs a single-pass dual-level request (Accurate + Fast) so prose stays
// maximally accurate while wide-tracked small headings (dropped by Accurate)
// are seamlessly recovered by Fast.
char *pagery_ocr_macos_png(const uint8_t *image_bytes, size_t len) {
    @autoreleasepool {
        if (!image_bytes || len == 0) {
            return NULL;
        }

        NSData *data = [NSData dataWithBytesNoCopy:(void *)image_bytes
                                            length:len
                                      freeWhenDone:NO];
        CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)data, NULL);
        if (!source) {
            return NULL;
        }
        CGImageRef cgImage = CGImageSourceCreateImageAtIndex(source, 0, NULL);
        CFRelease(source);
        if (!cgImage) {
            return NULL;
        }

        // Vision neural text detector rejects tiny images (< 8px on an edge)
        if (CGImageGetWidth(cgImage) < 8 || CGImageGetHeight(cgImage) < 8) {
            CGImageRelease(cgImage);
            char *empty = (char *)malloc(3);
            if (!empty) return NULL;
            memcpy(empty, "[]", 3);
            return empty;
        }

        __block NSMutableArray *accurateResults = [NSMutableArray array];
        __block NSMutableArray *fastResults = [NSMutableArray array];
        __block BOOL accurateOk = YES;

        VNRecognizeTextRequest *accurateReq = [[VNRecognizeTextRequest alloc]
            initWithCompletionHandler:^(VNRequest *req, NSError *error) {
                if (error != nil) {
                    accurateOk = NO;
                    return;
                }
                pagery_collect_observations(req.results, accurateResults);
            }];
        accurateReq.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
        accurateReq.usesLanguageCorrection = YES;
        accurateReq.minimumTextHeight = 0.003f;

        if (@available(macOS 13.0, *)) {
            accurateReq.automaticallyDetectsLanguage = YES;
        }
        if (@available(macOS 12.0, *)) {
            NSArray<NSString *> *supported =
                [accurateReq supportedRecognitionLanguagesAndReturnError:NULL];
            if (supported && supported.count > 0) {
                NSMutableArray<NSString *> *preferred = [NSMutableArray array];
                for (NSString *lang in @[@"en-US", @"tr-TR"]) {
                    if ([supported containsObject:lang]) {
                        [preferred addObject:lang];
                    }
                }
                if (preferred.count > 0) {
                    accurateReq.recognitionLanguages = preferred;
                }
            }
        }

        VNRecognizeTextRequest *fastReq = [[VNRecognizeTextRequest alloc]
            initWithCompletionHandler:^(VNRequest *req, NSError *error) {
                if (error != nil) {
                    return;
                }
                pagery_collect_observations(req.results, fastResults);
            }];
        fastReq.recognitionLevel = VNRequestTextRecognitionLevelFast;
        fastReq.usesLanguageCorrection = NO;
        fastReq.minimumTextHeight = 0.003f;

        VNImageRequestHandler *handler = [[VNImageRequestHandler alloc]
            initWithCGImage:cgImage options:@{}];
        NSError *performError = nil;
        BOOL performed = [handler performRequests:@[accurateReq, fastReq] error:&performError];
        CGImageRelease(cgImage);

        if (!performed || !accurateOk || performError != nil) {
            return NULL;
        }

        NSMutableArray *merged = [NSMutableArray arrayWithArray:accurateResults];
        for (NSDictionary *item in fastResults) {
            if (!pagery_overlaps_any(item, accurateResults)) {
                [merged addObject:item];
            }
        }

        NSError *jsonError = nil;
        NSData *jsonData = [NSJSONSerialization dataWithJSONObject:merged
                                                           options:0
                                                             error:&jsonError];
        if (!jsonData || jsonError != nil) {
            return NULL;
        }

        char *out = (char *)malloc(jsonData.length + 1);
        if (!out) {
            return NULL;
        }
        memcpy(out, jsonData.bytes, jsonData.length);
        out[jsonData.length] = '\0';
        return out;
    }
}

void pagery_ocr_free_string(char *ptr) {
    if (ptr) {
        free(ptr);
    }
}
