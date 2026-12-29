package app.nova.work;

import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.safety.Safelist;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

final class WorkspaceRules {
    private static final Safelist RICH_TEXT = Safelist.basic()
            .addTags("h1", "h2", "h3", "h4", "h5", "h6", "s", "del", "mark", "hr", "div")
            .removeProtocols("a", "href", "ftp")
            .addEnforcedAttribute("a", "rel", "nofollow noopener noreferrer");

    static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Record not found");
    }

    static void oneParent(UUID a, UUID b) {
        if ((a == null) == (b == null)) {
            throw invalid("Select exactly one parent");
        }
    }

    static void dateRange(LocalDate start, LocalDate due) {
        if (start != null && due != null && start.isAfter(due)) {
            throw invalid("Start date must not be after due date");
        }
    }

    static String text(String value) {
        if (value == null) return "";
        if (value.indexOf('\0') >= 0) throw invalid("Invalid text");
        return value;
    }

    static String richText(String value) {
        return Jsoup.clean(text(value), "", RICH_TEXT, new Document.OutputSettings().prettyPrint(false));
    }

    static SqlArrayValue tags(List<String> tags) {
        var unique = new LinkedHashMap<String, String>();
        if (tags != null) {
            for (String tag : tags) {
                String label = text(tag).strip();
                unique.putIfAbsent(label.toLowerCase(Locale.ROOT), label);
            }
        }
        return new SqlArrayValue("text", unique.values().toArray());
    }
}
