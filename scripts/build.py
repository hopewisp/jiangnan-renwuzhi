# -*- coding: utf-8 -*-
"""构建脚本：把 src/ 下的 CSS / JS / 数据内联进 index.html，连同 public/ 静态资源一起输出到 dist/。

用法：
    python -I scripts/build.py                      # 输出 dist/（index.html + portraits/）
    python -I scripts/build.py --zip [包名.zip]      # 另外打包为 dist/<包名>.zip，不带值时为 jiangnan-renwuzhi.zip
    python -I scripts/build.py --out <目录>          # 自定义输出目录，默认 dist/
"""
import argparse
import os
import re
import shutil
import time
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENTRY = 'index.html'
DEFAULT_DIST = os.path.join(ROOT, 'dist')
DEFAULT_ZIP_NAME = 'jiangnan-renwuzhi.zip'

# 立绘根路径：开发入口在项目根目录，立绘位于 public/ 下；构建后二者同级，改为相对页面本身
DEV_ASSET_BASE = "<script>window.ASSET_BASE = 'public/';</script>"
DIST_ASSET_BASE = "<script>window.ASSET_BASE = '';</script>"


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


def render():
    html = read(ENTRY)
    html = html.replace(
        '<link rel="stylesheet" href="src/styles/poster.css">',
        '<style>\n' + read('src/styles/poster.css') + '\n</style>', 1)
    html = html.replace(
        '<script src="src/data/app-data.js"></script>',
        '<script>\n' + read('src/data/app-data.js') + '\n</script>', 1)
    html = html.replace(
        '<script src="src/js/poster.js"></script>',
        '<script>\n' + read('src/js/poster.js') + '\n</script>', 1)
    html = html.replace(DEV_ASSET_BASE, DIST_ASSET_BASE, 1)

    assert DIST_ASSET_BASE in html, '未找到立绘根路径配置（window.ASSET_BASE）'
    left = re.findall(r'(?:src|href)="(?:src|public)/', html)
    assert not left, f'仍有本地源码引用未内联: {left}'
    return html


def clean(dist):
    """清空输出目录，避免残留旧版本的立绘或压缩包。"""
    for name in os.listdir(dist):
        path = os.path.join(dist, name)
        try:
            if os.path.isdir(path):
                shutil.rmtree(path)
            else:
                os.remove(path)
        except PermissionError:
            raise SystemExit(f'无法清理 {path}，请先关闭占用输出目录的程序（如资源管理器窗口）后重试')


def build(dist):
    os.makedirs(dist, exist_ok=True)
    clean(dist)
    html = render()
    with open(os.path.join(dist, ENTRY), 'w', encoding='utf-8') as f:
        f.write(html)
    shutil.copytree(os.path.join(ROOT, 'public'), dist, dirs_exist_ok=True)
    return html


def check(dist, html):
    """产物自检：页面引用到的每张立绘都必须已随包输出，保证解压即可打开。"""
    refs = set(re.findall(r'["\'(](portraits/[A-Za-z0-9_./-]+)', html))
    missing = [r for r in sorted(refs) if not os.path.isfile(os.path.join(dist, r))]
    assert refs and not missing, f'产物缺少页面引用的立绘: {missing[:5]}'
    return len(refs)


def package(dist, zip_name):
    """把 dist/ 的内容打包为 dist/<zip_name>，解压后得到一个与压缩包同名的目录。"""
    top = os.path.splitext(zip_name)[0]
    files = []
    for dirpath, _, names in os.walk(dist):
        for name in names:
            rel = os.path.relpath(os.path.join(dirpath, name), dist).replace(os.sep, '/')
            if rel != ENTRY:
                files.append(rel)
    files.sort()
    files.insert(0, ENTRY)

    zip_path = os.path.join(dist, zip_name)
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
        for rel in files:
            path = os.path.join(dist, rel)
            info = zipfile.ZipInfo(top + '/' + rel, time.localtime(os.path.getmtime(path))[:6])
            info.external_attr = 0o100644 << 16  # 统一文件权限，避免不同平台产出的压缩包不一致
            info.compress_type = zipfile.ZIP_DEFLATED
            with open(path, 'rb') as f:
                zf.writestr(info, f.read())
    return zip_path, len(files)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description='构建江南人物志：内联源码并输出到 dist/，可选打包 zip')
    ap.add_argument('--out', default=DEFAULT_DIST, help='输出目录，默认 dist/')
    ap.add_argument('--zip', nargs='?', const=DEFAULT_ZIP_NAME, default=None, metavar='包名.zip',
                    help='另外打包为 <输出目录>/<包名>.zip，不带值时为 jiangnan-renwuzhi.zip')
    args = ap.parse_args()
    dist = os.path.abspath(args.out)
    html = build(dist)
    refs = check(dist, html)
    print('built', os.path.join(dist, ENTRY), len(html), 'chars |', refs, 'portraits referenced, all present')
    if args.zip:
        zip_path, count = package(dist, args.zip)
        print('packaged', zip_path, '|', count, 'files |', os.path.getsize(zip_path), 'bytes')
