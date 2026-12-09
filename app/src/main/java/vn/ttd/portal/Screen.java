package vn.ttd.portal;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;

/** Một màn hình trong ứng dụng. view() tạo một lần, reload() tải lại dữ liệu từ máy chủ. */
abstract class Screen {
    final MainActivity m;
    private View root;

    Screen(MainActivity m) { this.m = m; }

    abstract View build();

    final View view() {
        if (root == null) root = build();
        return root;
    }

    void reload() { }
    void stop() { }
}

/** Dòng dữ liệu dùng chung cho các danh sách. */
final class Row {
    String title = "", sub = "", extra = "", right = "", avatar = null;
    boolean bold = false;
    int badge = 0;
    Object tag;

    Row(String title, String sub) { this.title = title; this.sub = sub; }
}

final class RowAdapter extends BaseAdapter {
    final ArrayList<Row> rows = new ArrayList<>();
    private final Context c;

    RowAdapter(Context c) { this.c = c; }

    @Override public int getCount() { return rows.size(); }
    @Override public Object getItem(int i) { return rows.get(i); }
    @Override public long getItemId(int i) { return i; }

    @Override
    public View getView(int i, View convert, ViewGroup parent) {
        Row r = rows.get(i);
        LinearLayout line = new LinearLayout(c);
        line.setOrientation(LinearLayout.HORIZONTAL);
        line.setGravity(Gravity.CENTER_VERTICAL);
        line.setPadding(Ui.dp(c, 14), Ui.dp(c, 10), Ui.dp(c, 14), Ui.dp(c, 10));
        line.setBackgroundColor(Color.WHITE);

        if (r.avatar != null) {
            TextView av = Ui.avatar(c, r.avatar);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(Ui.dp(c, 44), Ui.dp(c, 44));
            lp.rightMargin = Ui.dp(c, 12);
            line.addView(av, lp);
        }

        LinearLayout mid = new LinearLayout(c);
        mid.setOrientation(LinearLayout.VERTICAL);
        TextView t = Ui.tv(c, r.title, 15, Ui.TEXT, r.bold);
        t.setMaxLines(1);
        t.setEllipsize(android.text.TextUtils.TruncateAt.END);
        mid.addView(t);
        if (!r.sub.isEmpty()) {
            TextView s = Ui.tv(c, r.sub, 13, r.bold ? Ui.TEXT : Ui.MUTED, false);
            s.setMaxLines(2);
            s.setEllipsize(android.text.TextUtils.TruncateAt.END);
            mid.addView(s);
        }
        if (!r.extra.isEmpty()) {
            TextView e = Ui.tv(c, r.extra, 12, Ui.MUTED, false);
            e.setMaxLines(1);
            mid.addView(e);
        }
        line.addView(mid, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        if (!r.right.isEmpty() || r.badge > 0) {
            LinearLayout rt = new LinearLayout(c);
            rt.setOrientation(LinearLayout.VERTICAL);
            rt.setGravity(Gravity.END);
            if (!r.right.isEmpty()) rt.addView(Ui.tv(c, r.right, 11, Ui.MUTED, false));
            if (r.badge > 0) {
                TextView b = Ui.tv(c, String.valueOf(r.badge), 11, Color.WHITE, true);
                b.setGravity(Gravity.CENTER);
                b.setBackground(Ui.round(c, Ui.RED, 10));
                b.setPadding(Ui.dp(c, 7), Ui.dp(c, 1), Ui.dp(c, 7), Ui.dp(c, 1));
                LinearLayout.LayoutParams bl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                bl.topMargin = Ui.dp(c, 4);
                rt.addView(b, bl);
            }
            line.addView(rt);
        }
        return line;
    }
}
