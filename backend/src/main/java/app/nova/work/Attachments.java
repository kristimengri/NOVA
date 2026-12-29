package app.nova.work;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;

import static app.nova.work.WorkspaceRules.*;
import static app.nova.work.WorkspaceStore.Kind.*;

@Service
class Attachments {
    private static final int LIMIT = 5 * 1024 * 1024;
    private static final Pattern NAME = Pattern.compile("[\\p{L}\\p{N}_-][\\p{L}\\p{N}\\p{M} _().-]*\\.[a-zA-Z]+");
    private final WorkspaceStore store;
    private final JdbcTemplate db;

    Attachments(WorkspaceStore store, JdbcTemplate db) {
        this.store = store;
        this.db = db;
    }

    record File(String name, byte[] content) {}

    @Transactional
    public JsonNode add(UUID owner, UUID taskId, UUID projectId, MultipartFile file) {
        oneParent(taskId, projectId);
        File upload = checked(file);
        store.lock(owner);
        store.require(owner, TASKS, taskId);
        store.require(owner, PROJECTS, projectId);
        UUID id = store.save(owner, ATTACHMENTS, null, upload.name(), "task_id,project_id,name,content",
                taskId, projectId, upload.name(), upload.content());
        return store.get(owner, ATTACHMENTS, id);
    }

    public File download(UUID owner, UUID id) {
        return db.query("select name,content from attachments where owner_id=? and id=?",
                (rs, i) -> new File(rs.getString(1), rs.getBytes(2)), owner, id)
                .stream().findFirst().orElseThrow(WorkspaceRules::missing);
    }

    static File checked(MultipartFile file) {
        String name = file.getOriginalFilename();
        if (name == null || name.length() > 180 || !NAME.matcher(name).matches() || name.contains("..")) {
            throw invalid("Invalid file name");
        }
        if (file.isEmpty() || file.getSize() > LIMIT) throw invalid("File must be between 1 byte and 5 MiB");
        byte[] content;
        try (var stream = file.getInputStream()) {
            content = stream.readNBytes(LIMIT + 1);
        } catch (IOException e) {
            throw invalid("Unreadable file");
        }
        if (content.length == 0 || content.length > LIMIT) throw invalid("Invalid file size");
        String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        boolean valid = switch (extension) {
            case "txt", "md", "csv" -> plainText(content);
            case "pdf" -> startsWith(content, "%PDF-");
            case "png" -> startsWith(content, "\u0089PNG\r\n\032\n");
            case "jpg", "jpeg" -> startsWith(content, "\u00ff\u00d8\u00ff");
            default -> false;
        };
        if (!valid) throw invalid("Expected UTF-8 text, Markdown, CSV, PDF, PNG or JPEG");
        return new File(name, content);
    }

    private static boolean startsWith(byte[] content, String signature) {
        byte[] prefix = signature.getBytes(StandardCharsets.ISO_8859_1);
        return content.length > prefix.length && Arrays.equals(content, 0, prefix.length, prefix, 0, prefix.length);
    }

    private static boolean plainText(byte[] content) {
        try {
            return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(content)).chars()
                    .noneMatch(c -> Character.isISOControl(c) && c != '\r' && c != '\n' && c != '\t');
        } catch (CharacterCodingException e) {
            return false;
        }
    }
}
