# -*- coding: utf-8 -*-
"""把开发目录中的 HTML / CSS / JS / 数据合并为最终可单文件访问的 HTML。"""
import argparse
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_OUT = os.path.abspath(os.path.join(HERE, '江南人物志.html'))


def read(rel):
    with open(os.path.join(HERE, rel), encoding='utf-8') as f:
        return f.read()


def build(out_path):
    html = read('index.html')
    css = read('styles/poster.css')
    js = read('scripts/poster.js')
    data_js = read('data/app-data.js')

    # 开发入口与最终文件都在项目根目录，共用同级 jnbj_assets/ 图片目录
    data_js = data_js.replace('"../jnbj_assets/', '"jnbj_assets/')

    html = html.replace(
        '<link rel="stylesheet" href="styles/poster.css">',
        '<style>\n' + css + '\n</style>', 1)
    html = html.replace(
        '<script src="data/app-data.js"></script>',
        '<script>\n' + data_js + '\n</script>', 1)
    html = html.replace(
        '<script src="scripts/poster.js"></script>',
        '<script>\n' + js + '\n</script>', 1)

    left = re.findall(r'(?:src|href)="(styles/|scripts/|data/)', html)
    assert not left, f'仍有外部本地资源引用: {left}'

    with open(out_path, 'w', encoding='utf-8') as f:
        f.write(html)
    print('written', out_path, len(html), 'chars')
    print('  css', len(css), '| js', len(js), '| data', len(data_js))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=DEFAULT_OUT)
    args = ap.parse_args()
    build(os.path.abspath(args.out))
